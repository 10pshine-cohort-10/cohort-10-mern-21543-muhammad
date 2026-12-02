import { expect } from 'chai';
import { describe, it } from 'mocha';
import { hashPassword, verifyPassword, dummyHash } from '../src/auth/password.js';
import { AuthError } from '../src/auth/types.js';

describe('Password work admission', function (): void {
  this.timeout(10000);
  it('bounds combined hashing and verification and frees capacity afterward', async (): Promise<void> => {
    const pending = [hashPassword('capacity test password'), verifyPassword('unknown user password', dummyHash)];
    try {
      for (const attempt of [() => hashPassword('another password'), () => verifyPassword('another password', dummyHash)]) {
        let failure: unknown;
        try { await attempt(); } catch (error: unknown) { failure = error; }
        expect(failure).to.be.instanceOf(AuthError);
        expect((failure as AuthError).status).to.equal(503);
      }
      await Promise.all(pending);
      expect(await hashPassword('capacity recovered password')).to.match(/^scrypt-v1:/);
    } catch (error: unknown) { throw new Error('Password admission regression failed', { cause: error }); }
    finally { await Promise.allSettled(pending); }
  });
});
