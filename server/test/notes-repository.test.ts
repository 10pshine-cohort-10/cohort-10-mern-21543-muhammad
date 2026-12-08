import { expect } from 'chai';
import { describe, it } from 'mocha';
import type { Pool } from 'mysql2/promise';
import { MysqlNotesRepository } from '../src/notes/repository.js';

describe('Notes repository failures', (): void => {
  it('removes SQL and private note text from every database error', async (): Promise<void> => {
    const repository = new MysqlNotesRepository((): Pool => { throw new Error('secret SQL and private content'); });
    const operations: (() => Promise<unknown>)[] = [
      () => repository.list(1, 20, 0), () => repository.find(1, 1),
      () => repository.create(1, { title: 't', content: '' }),
      () => repository.update(1, 1, { title: 't', content: '' }), () => repository.delete(1, 1),
    ];
    for (const operation of operations) {
      let caught: unknown;
      try { await operation(); } catch (error: unknown) { caught = error; }
      expect(caught).to.be.instanceOf(Error);
      expect((caught as Error).message).to.match(/^Unable to /);
      expect((caught as Error).message).not.to.include('secret');
    }
  });
});
