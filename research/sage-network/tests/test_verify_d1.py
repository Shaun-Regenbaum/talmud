"""Load SQL exports using captured Abaye links and the graph's real schema."""
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'research/sage-network/storage'))
from verify_d1 import load_sql

ROWS = json.loads((ROOT / 'packages/talmud/tests/fixtures/sage-links-abaye-real.json').read_text())['rows']
MIGRATIONS = ROOT / 'packages/talmud/migrations-sage-graph'


class LoadSqlTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.export = Path(temporary.name) / 'export.sql'
        source = sqlite3.connect(':memory:')
        self.addCleanup(source.close)
        source.execute('CREATE TABLE links(ref TEXT,s TEXT,o TEXT,relation TEXT,quote TEXT,reason TEXT)')
        self.rows = [tuple(row[key] for key in ('ref', 's', 'o', 'relation', 'quote', 'reason')) for row in ROWS]
        source.executemany('INSERT INTO links VALUES(?,?,?,?,?,?)', self.rows)
        self.statements = list(source.iterdump())

    def database(self):
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        return db

    def test_transaction_wrapped_dump_survives_small_chunks(self):
        self.export.write_text('\n'.join(self.statements), encoding='utf-8')
        for chunk in (1, 17, 4096, 64_000_000):
            with self.subTest(chunk=chunk):
                db = self.database()
                load_sql(db, self.export, chunk=chunk)
                self.assertEqual(db.execute('SELECT * FROM links ORDER BY rowid').fetchall(), self.rows)
                self.assertFalse(db.in_transaction)

    def test_rollback_undoes_all_chunks(self):
        self.export.write_text('\n'.join(self.statements[:-1] + ['ROLLBACK;']), encoding='utf-8')
        db = self.database()
        load_sql(db, self.export, chunk=4096)
        self.assertFalse(db.in_transaction)
        self.assertEqual(db.execute('SELECT name FROM sqlite_master').fetchall(), [])

    def test_failed_statement_leaves_earlier_chunks_uncommitted(self):
        self.export.write_text('\n'.join(self.statements[:-1] + ['SELECT * FROM missing_table;']), encoding='utf-8')
        db = self.database()
        isolation_level = db.isolation_level
        with self.assertRaisesRegex(sqlite3.OperationalError, 'no such table'):
            load_sql(db, self.export, chunk=4096)
        self.assertTrue(db.in_transaction)
        self.assertEqual(db.isolation_level, isolation_level)
        db.rollback()
        self.assertEqual(db.execute('SELECT name FROM sqlite_master').fetchall(), [])

    def test_open_transaction_stays_open_at_end_of_file(self):
        self.export.write_text('\n'.join(self.statements[:-1]), encoding='utf-8')
        db = self.database()
        load_sql(db, self.export, chunk=4096)
        self.assertTrue(db.in_transaction)
        db.rollback()
        self.assertEqual(db.execute('SELECT name FROM sqlite_master').fetchall(), [])

    def test_same_line_statements_and_final_statement_without_semicolon(self):
        self.export.write_text(' '.join(self.statements).removesuffix(';'), encoding='utf-8')
        db = self.database()
        load_sql(db, self.export, chunk=17)
        self.assertEqual(db.execute('SELECT * FROM links ORDER BY rowid').fetchall(), self.rows)
        self.assertFalse(db.in_transaction)

    def test_insert_before_begin_keeps_its_own_commit(self):
        statements = self.statements[1:3] + ['BEGIN;'] + self.statements[3:-1] + ['ROLLBACK;']
        self.export.write_text('\n'.join(statements), encoding='utf-8')
        db = self.database()
        isolation_level = db.isolation_level
        load_sql(db, self.export, chunk=4096)
        self.assertEqual(db.execute('SELECT * FROM links').fetchall(), self.rows[:1])
        self.assertFalse(db.in_transaction)
        self.assertEqual(db.isolation_level, isolation_level)

    def test_unwrapped_export_does_not_start_a_transaction(self):
        self.export.write_text('\n'.join(self.statements[1:-1]), encoding='utf-8')
        for isolation_level in (None, '', 'DEFERRED', 'IMMEDIATE'):
            with self.subTest(isolation_level=isolation_level):
                db = self.database()
                db.isolation_level = isolation_level
                load_sql(db, self.export, chunk=4096)
                self.assertEqual(db.execute('SELECT * FROM links ORDER BY rowid').fetchall(), self.rows)
                self.assertFalse(db.in_transaction)
                self.assertEqual(db.isolation_level, isolation_level)

    def test_callers_open_transaction_is_not_committed(self):
        self.export.write_text('\n'.join(self.statements[1:-1]), encoding='utf-8')
        for isolation_level in (None, ''):
            with self.subTest(isolation_level=isolation_level):
                db = self.database()
                db.isolation_level = isolation_level
                db.execute('BEGIN')
                load_sql(db, self.export, chunk=4096)
                self.assertTrue(db.in_transaction)
                self.assertEqual(db.isolation_level, isolation_level)
                db.rollback()
                self.assertEqual(db.execute('SELECT name FROM sqlite_master').fetchall(), [])

    def test_multiline_literal_keeps_semicolons_and_quotes(self):
        # Store real SQL as text to exercise quoted semicolons over more than 50 lines.
        schema = (MIGRATIONS / '0003_shared_records.sql').read_text()
        source = self.database()
        source.execute('CREATE TABLE schema_text(sql TEXT)')
        source.execute('INSERT INTO schema_text VALUES(?)', (schema,))
        statements = list(source.iterdump())
        self.export.write_text('\n'.join(statements[1:-1]), encoding='utf-8')
        for chunk in (1, 17, 4096):
            with self.subTest(chunk=chunk):
                db = self.database()
                load_sql(db, self.export, chunk=chunk)
                self.assertEqual(db.execute('SELECT sql FROM schema_text').fetchone(), (schema,))

    def test_long_trigger_is_one_statement(self):
        schema = (MIGRATIONS / '0001_graph.sql').read_text()
        schema = schema.replace('BEGIN SELECT', 'BEGIN\n' + '\n' * 60 + 'SELECT').replace('; END;', ';\nEND;')
        expected = self.database()
        expected.executescript(schema)
        self.export.write_text(schema, encoding='utf-8')
        db = self.database()
        load_sql(db, self.export, chunk=1)
        self.assertEqual(db.execute('SELECT name,sql FROM sqlite_master ORDER BY name').fetchall(),
                         expected.execute('SELECT name,sql FROM sqlite_master ORDER BY name').fetchall())


if __name__ == '__main__':
    unittest.main()
