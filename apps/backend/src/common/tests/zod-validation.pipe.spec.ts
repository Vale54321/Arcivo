import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../pipes/zod-validation.pipe';

describe(ZodValidationPipe.name, () => {
  const pipe = new ZodValidationPipe(z.object({ name: z.string().trim().min(1) }).strict());

  it('returns the parsed value', () => {
    expect(pipe.transform({ name: ' Ada ' })).toEqual({ name: 'Ada' });
  });

  it('names the invalid fields', () => {
    let error: unknown;
    try {
      pipe.transform({ name: 1 });
    } catch (cause) {
      error = cause;
    }

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      message: 'Validation failed',
      errors: { formErrors: [], fieldErrors: { name: [expect.any(String)] } },
    });
  });

  it('rejects unknown fields', () => {
    expect(() => pipe.transform({ name: 'Ada', isAdmin: true })).toThrow(BadRequestException);
  });
});
