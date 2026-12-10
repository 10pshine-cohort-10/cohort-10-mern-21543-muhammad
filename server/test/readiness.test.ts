import { expect } from 'chai';
import { describe, it } from 'mocha';
import { assertAuthSchema } from '../src/database/readiness.js';

describe('Authentication startup gate', (): void => {
  it('checks all required tables without reading account data', async (): Promise<void> => {
    const queries: string[] = [];
    try {
      await assertAuthSchema({ query(sql: string): Promise<unknown> { queries.push(sql); return Promise.resolve([]); } });
      expect(queries).to.have.length(3);
      expect(queries[0]).to.include('FROM users LIMIT 0');
      expect(queries[1]).to.include('FROM auth_sessions LIMIT 0');
      expect(queries[2]).to.include('FROM notes LIMIT 0');
    } catch (error: unknown) { throw new Error('Schema readiness check failed', { cause: error }); }
  });
  it('rejects a missing session schema with setup instructions', async (): Promise<void> => {
    let caught: unknown;
    try {
      await assertAuthSchema({ query(sql: string): Promise<unknown> {
        return sql.includes('auth_sessions') ? Promise.reject(new Error('private SQL details')) : Promise.resolve([]);
      } });
    } catch (error: unknown) { caught = error; }
    expect(caught).to.be.instanceOf(Error);
    expect((caught as Error).message).to.include('npm run db:setup');
    expect((caught as Error).message).not.to.include('private SQL details');
  });  it('rejects a missing notes schema with setup instructions', async (): Promise<void> => {
    let caught: unknown;
    try {
      await assertAuthSchema({ query(sql: string): Promise<unknown> {
        return sql.includes('FROM notes') ? Promise.reject(new Error('private SQL details')) : Promise.resolve([]);
      } });
    } catch (error: unknown) { caught = error; }
    expect(caught).to.be.instanceOf(Error);
    expect((caught as Error).message).to.include('npm run db:setup');
    expect((caught as Error).message).not.to.include('private SQL details');
  });
});
