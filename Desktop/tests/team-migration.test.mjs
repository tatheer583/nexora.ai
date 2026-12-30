import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DesktopDatabase,TeamEngine,localOwner,LATEST_SCHEMA_VERSION} from '../dist/main/core-exports.mjs';

const fixtureTables=['workspaces','employees','employee_versions','connections','workflows','runs','run_events',
  'conversations','messages','opportunities','proposals','approval_audit','projects','finance_entries','knowledge_docs',
  'meter_readings','budget_reservations','protected_secrets','user_ai_models'];
function seed(db) {
  const present=[];
  for(const table of fixtureTables) {
    const columns=db.conn.prepare('PRAGMA table_info('+table+')').all();
    if(!columns.length)continue;
    const special={role:'owner',workspace_id:'ws_old',id:table==='workspaces'?'ws_old':'test-'+table,active:0,
      amount:127.75,currency:'AED',status:table==='finance_entries'?'received':'draft',version:2,secret_key_name:'ref-fixture',
      input_tokens:59,output_tokens:42,cipher_b64:'ZmljdGlvbg==',name:'Fixture',company_name:'Fictional cafe'};
    const subset=columns.filter(c=>c.pk || (c.notnull && c.dflt_value===null) || Object.hasOwn(special,c.name));
    const values=subset.map(c=>c.pk&&c.type==='INTEGER'?1:
      special[c.name]??(c.type==='INTEGER'||c.type==='REAL'?5:c.name.endsWith('_json')?'[]':'fixture-'+c.name));
    db.conn.prepare('INSERT INTO '+table+' ('+subset.map(c=>c.name).join(',')+') VALUES ('+subset.map(()=>'?').join(',')+')').run(...values);
    present.push([table,columns.map(c=>c.name)]);
  }
  return present;
}
function rows(db,tables){
  return Object.fromEntries(tables.map(([table,cols])=>[table,db.conn.prepare('SELECT '+cols.join(',')+' FROM '+table).all()]));
}
for(const version of Array.from({length:LATEST_SCHEMA_VERSION-1},(_,i)=>i+1)){
  test('SQLite v'+version+' → current on a WAL-safe copy, failure rollback, read-only facts and restore',()=>{
    const root=mkdtempSync(join(tmpdir(),'nexora-migrations-'));
    const paths=['original','copy','upgrade','restore'].map(n=>join(root,n+'.db'));
    const old=new DesktopDatabase(paths[0],false);
    let tables,before;
    try {
      assert.equal(old.migrateTo(version),version);
      tables=seed(old);before=rows(old,tables);
      assert.equal(old.backupTo(paths[1]).integrityOk,true);
    } finally {old.close();}
    const db=new DesktopDatabase(paths[1]);
    try {
      assert.equal(db.getSchemaVersion(),LATEST_SCHEMA_VERSION);
      assert.deepEqual(rows(db,tables),before);
      const team=new TeamEngine(db);
      assert.equal(team.command(localOwner('ws_old'),{op:'state'}).policy.enabled,false);
      assert.equal(db.conn.prepare('SELECT active FROM employees').get().active,0);
      assert.throws(()=>db.migrateTo(LATEST_SCHEMA_VERSION+1,[{version:LATEST_SCHEMA_VERSION+1,name:'forced-failure',
        upSql:"UPDATE employees SET active=1; CREATE TABLE fail_probe(x); INSERT INTO missing_table VALUES(1);",downSql:''}]));
      assert.deepEqual(rows(db,tables),before);
      assert.equal(db.getSchemaVersion(),LATEST_SCHEMA_VERSION);
      assert.equal(db.conn.prepare("SELECT 1 FROM sqlite_master WHERE name='fail_probe'").get(),undefined);
      assert.equal(db.backupTo(paths[2]).integrityOk,true);
      assert.equal(db.rollbackTo(4),4);
      assert.deepEqual(rows(db,tables),before);
      assert.equal(db.migrateTo(),LATEST_SCHEMA_VERSION);
    } finally {db.close();}
    assert.equal(DesktopDatabase.restoreFromBackup(paths[2],paths[3]).restored,true);
    const restored=new DesktopDatabase(paths[3]);
    try {
      assert.deepEqual(rows(restored,tables),before);
      assert.deepEqual(restored.conn.prepare('PRAGMA foreign_key_check').all(),[]);
    } finally {restored.close();rmSync(root,{recursive:true,force:true,maxRetries:2});}
  });
}
