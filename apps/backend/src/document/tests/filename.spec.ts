import { contentDisposition, decodeUploadFilename } from '../utils/filename';

describe(decodeUploadFilename.name, () => {
  it.each([
    ['invoice.pdf', 'invoice.pdf'],
    ['%C3%84rzte%20%26%20B%C3%BCro.pdf', 'Ärzte & Büro.pdf'],
    ['%20invoice.pdf%20', 'invoice.pdf'],
    // Only the last part of a path is kept, so nobody can choose a directory.
    ['..%2F..%2Fetc%2Fpasswd', 'passwd'],
    ['C%3A%5CUsers%5Cada%5Cinvoice.pdf', 'invoice.pdf'],
  ])('decodes %s', (raw, expected) => {
    expect(decodeUploadFilename(raw)).toBe(expected);
  });

  it.each([undefined, '', '%20', '.', '..', '..%2F..', '%E0%A4%A'])('rejects %s', (raw) => {
    expect(decodeUploadFilename(raw)).toBeNull();
  });
});

describe(contentDisposition.name, () => {
  it('keeps plain names unchanged', () => {
    expect(contentDisposition('invoice.pdf')).toBe(
      `inline; filename="invoice.pdf"; filename*=UTF-8''invoice.pdf`,
    );
  });

  it('carries non-ASCII names in the encoded parameter', () => {
    expect(contentDisposition('Büro (1).pdf', 'attachment')).toBe(
      `attachment; filename="B_ro (1).pdf"; filename*=UTF-8''B%C3%BCro%20%281%29.pdf`,
    );
  });

  it('does not let a name break out of the header value', () => {
    const header = contentDisposition('a"; filename="b.exe\r\nX-Evil: 1');

    expect(header).toContain('filename="a_; filename=_b.exe__X-Evil: 1"');
    expect(header).not.toMatch(/[\r\n]/);
  });
});
