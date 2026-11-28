import { expect } from 'chai';
import { describe, it } from 'mocha';
import { databaseConfig } from '../src/database/config.js';

const valid = { DB_HOST: 'localhost', DB_USER: 'notes_app', DB_PASSWORD: 'test-only', DB_NAME: 'notes_app' };
describe('Database configuration', (): void => {
  it('uses bounded connections and disables multiple statements', (): void => {
    const config = databaseConfig(valid);
    expect(config.port).to.equal(3306);
    expect(config.multipleStatements).to.equal(false);
    expect(config.connectionLimit).to.equal(5);
    expect(config.queueLimit).to.equal(20);
  });
  for (const key of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    it('rejects missing ' + key + ' without exposing credentials', (): void => {
      expect(() => databaseConfig({ ...valid, [key]: '' })).to.throw(key + ' is required');
    });
  }
  for (const port of ['0', '65536', '3.5', 'abc', '']) {
    it('rejects invalid port ' + JSON.stringify(port), (): void => {
      expect(() => databaseConfig({ ...valid, DB_PORT: port })).to.throw('DB_PORT');
    });
  }
});
