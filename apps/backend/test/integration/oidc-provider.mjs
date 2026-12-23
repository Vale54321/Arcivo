import { createHash, createSign, generateKeyPairSync, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';

export const CLIENT = { id: 'arcivo', secret: 'client-s3cret' };

/**
 * A small OpenID Connect provider that logs everybody in without asking. Real
 * providers are covered by the end-to-end tests. This one can also misbehave:
 *
 * - `person`: claims of the person who logs in
 * - `deny`: the person cancels
 * - `tamper`: changes the claims of the ID token before it is signed
 * - `forge`: signs the ID token with a key that is not published
 */
export async function startOidcProvider() {
  const published = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const codes = new Map();
  const tokens = new Map();
  const provider = { person: { sub: 'ada' }, deny: false, tamper: null, forge: false };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, provider.issuer);
    const json = (body, status = 200) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };

    switch (url.pathname) {
      case '/.well-known/openid-configuration':
        return json({
          issuer: provider.issuer,
          authorization_endpoint: `${provider.issuer}/authorize`,
          token_endpoint: `${provider.issuer}/token`,
          userinfo_endpoint: `${provider.issuer}/userinfo`,
          jwks_uri: `${provider.issuer}/jwks`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
          code_challenge_methods_supported: ['S256'],
        });

      case '/jwks':
        return json({
          keys: [
            {
              ...published.publicKey.export({ format: 'jwk' }),
              kid: '1',
              alg: 'RS256',
              use: 'sig',
            },
          ],
        });

      case '/authorize': {
        const query = Object.fromEntries(url.searchParams);
        const target = new URL(query.redirect_uri);
        target.searchParams.set('state', query.state);
        if (provider.deny) {
          target.searchParams.set('error', 'access_denied');
        } else {
          const code = randomUUID();
          codes.set(code, { ...query, person: provider.person });
          target.searchParams.set('code', code);
        }
        response.writeHead(302, { Location: target.href });
        return response.end();
      }

      case '/token': {
        let body = '';
        for await (const chunk of request) body += chunk;
        const form = new URLSearchParams(body);
        const login = codes.get(form.get('code'));
        codes.delete(form.get('code'));
        const challenge = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url');
        const basic = `Basic ${Buffer.from(`${CLIENT.id}:${encodeURIComponent(CLIENT.secret)}`).toString('base64')}`;
        if (decodeBasic(request.headers.authorization) !== decodeBasic(basic)) {
          return json({ error: 'invalid_client' }, 401);
        }
        if (
          !login ||
          login.code_challenge !== challenge ||
          login.redirect_uri !== form.get('redirect_uri')
        ) {
          return json({ error: 'invalid_grant' }, 400);
        }

        const now = Math.floor(Date.now() / 1000);
        const claims = {
          iss: provider.issuer,
          aud: CLIENT.id,
          sub: login.person.sub,
          nonce: login.nonce,
          iat: now,
          exp: now + 300,
          ...provider.tamper,
        };
        const accessToken = randomUUID();
        tokens.set(accessToken, login.person);
        return json({
          access_token: accessToken,
          token_type: 'Bearer',
          id_token: sign(claims, provider.forge ? other.privateKey : published.privateKey),
        });
      }

      case '/userinfo': {
        const person = tokens.get(request.headers.authorization?.replace('Bearer ', ''));
        return person ? json(person) : json({ error: 'invalid_token' }, 401);
      }

      default:
        return json({ error: 'not_found' }, 404);
    }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  provider.issuer = `http://127.0.0.1:${server.address().port}`;
  provider.stop = () => {
    server.closeAllConnections();
    server.close();
  };
  return provider;
}

function decodeBasic(header = '') {
  return decodeURIComponent(Buffer.from(header.replace('Basic ', ''), 'base64').toString());
}

function sign(claims, key) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const content = `${encode({ alg: 'RS256', kid: '1' })}.${encode(claims)}`;
  return `${content}.${createSign('RSA-SHA256').update(content).sign(key, 'base64url')}`;
}
