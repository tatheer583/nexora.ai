import { randomUUID } from 'node:crypto';
import type { DesktopDatabase } from '../db';
import type { Actor, Artifact, Attempt, FileInfo, Observation, Review, Summary, TeamCommand, WorkItem, WorkOrder } from '../../shared/team';
import { check, rules, defaults, hash, identifier, numberIn, type TeamConfig } from './plan';

type Rows = {routines:import('../../shared/team').Routine; hires:import('../../shared/team').Hire; handoffs:import('../../shared/team').Handoff;goals:WorkOrder; tasks:WorkItem; attempts:Attempt; reviews:Review; files:FileInfo};
type Table = keyof Rows;
const json = JSON.stringify;
export const evidenceBytes = (file:Artifact) => Buffer.from(file.content,file.encoding ?? 'utf8');

export class TeamStore {
  constructor(readonly db: DesktopDatabase, readonly workspace: string, readonly clock: ()=>number) {}
  query(sql:string,...params:unknown[]) { return this.db.conn.prepare(sql).all(...params); }
  run(sql:string,...params:unknown[]) { return this.db.conn.prepare(sql).run(...params); }
  config(): TeamConfig {
    const [row] = this.query('SELECT * FROM team_config WHERE workspace=?',this.workspace);
    if (!row) return defaults();
    return {policy:{...rules,...JSON.parse(String(row.policy))},staff:JSON.parse(String(row.staff)),profiles:JSON.parse(String(row.profiles))};
  }
  writeConfig(c:TeamConfig) {
    this.run(`INSERT INTO team_config(workspace,policy,staff,profiles) VALUES(?,?,?,?)
      ON CONFLICT(workspace) DO UPDATE SET policy=excluded.policy,staff=excluded.staff,profiles=excluded.profiles`,
      this.workspace,json(c.policy),json(c.staff),json(c.profiles));
  }
  rows<T extends Table>(table:T, clause = '', ...params:unknown[]): Rows[T][] {
    return this.query('SELECT body FROM team_'+table+' WHERE workspace=? '+clause,this.workspace,...params)
      .map(r=>JSON.parse(String(r.body)));
  }
  get<T extends Table>(table:T, id:string):Rows[T] {
    const [r]=this.rows(table,'AND id=?',identifier(id));
    check(r,'Record not found in this workspace.');
    return r;
  }
  createGoal(g:WorkOrder, requestHash:string) {
    this.run('INSERT INTO team_goals VALUES (?,?,?,?,?,?,?,?)',this.workspace,g.id,g.trigger,requestHash,g.status,g.priority,g.updated,json(g));
  }
  goal(g:WorkOrder) {
    g.updated=this.clock();
    this.run('UPDATE team_goals SET status=?,priority=?,updated=?,body=? WHERE workspace=? AND id=?',g.status,g.priority,g.updated,json(g),this.workspace,g.id);
  }
  createTask(task:WorkItem) {
    this.run('INSERT INTO team_tasks VALUES(?,?,?,?,?,?,?,?,?)',this.workspace,task.id,task.goal,task.key,task.status,task.fence,task.revision,task.nextAt,json(task));
  }
  task(t:WorkItem, previousFence=t.fence, previousRevision=t.revision) {
    const r=this.run(`UPDATE team_tasks SET status=?,fence=?,revision=?,due=?,body=?
       WHERE workspace=? AND id=? AND fence=? AND revision=?`,t.status,t.fence,t.revision,t.nextAt,json(t),this.workspace,t.id,previousFence,previousRevision);
    check(Number(r.changes)===1,'Stale task version.');
  }
  start(a:Attempt) {
    this.run('INSERT INTO team_attempts VALUES(?,?,?,?,?,?,?,?,?)',this.workspace,a.session,a.task,a.goal,a.fence,a.revision,a.status,a.started,json(a));
  }
  attempt(a:Attempt) {
    const r=this.run("UPDATE team_attempts SET status=?,body=? WHERE workspace=? AND id=? AND status IN ('leased','running')",
      a.status,json(a),this.workspace,a.session);
    check(Number(r.changes)===1,'Attempt already settled.');
  }
  review(r:Review) {
    this.run(`INSERT INTO team_reviews VALUES(?,?,?,?,?,?) ON CONFLICT(workspace,id)
      DO UPDATE SET state=excluded.state,body=excluded.body`,this.workspace,r.id,r.goal,r.revision,r.state,json(r));
  }
  event(actor:string,type:string,detail:string,goal='',task='') {
    this.run('INSERT INTO team_events(workspace,at,goal,task,type,actor,detail) VALUES(?,?,?,?,?,?,?)',
      this.workspace,this.clock(),goal,task,type,actor,detail.slice(0,380));
  }
  put(t:WorkItem, f:Artifact, revision=t.revision): FileInfo {
    check(/^[a-z][a-z0-9-]{0,55}\.(html|png|md|json)$/.test(f.name),'Unexpected file name.');
    const bytes=evidenceBytes(f);
    check(bytes.length>0 && bytes.length<=3_000_000,'Invalid evidence size.');
    const info:FileInfo={id:randomUUID(),task:t.id,goal:t.goal,revision,name:f.name,mime:f.mime,
      encoding:f.encoding,created:this.clock(),sha256:hash(bytes),bytes:bytes.length};
    this.run('INSERT INTO team_files VALUES (?,?,?,?,?,?,?,?)',this.workspace,info.id,info.task,info.goal,info.name,revision,json(info),f.content);
    return info;
  }
  file(id:string): FileInfo & Artifact {
    const meta=this.get('files',id);
    const content=String(this.query('SELECT content FROM team_files WHERE workspace=? AND id=?',this.workspace,id)[0].content);
    const f = {...meta,content};
    check(hash(evidenceBytes(f))===meta.sha256,'Evidence changed. Stop and review.');
    return f;
  }
  seq() { return Number(this.query('SELECT MAX(id) AS seq FROM team_events WHERE workspace=?',this.workspace)[0].seq ?? 0); }
  snapshot(actor:Actor, cmd:Extract<TeamCommand,{op:'state'}>):Summary {
    const ws=this.db.getWorkspace(this.workspace);
    check(ws,'Company not found.');
    const limit=numberIn(cmd.limit ?? 15,1,50);
    const cursor=numberIn(cmd.before ?? Number.MAX_SAFE_INTEGER,1,Number.MAX_SAFE_INTEGER);
    const goals=cmd.goal ? [this.get('goals',cmd.goal)] :
      this.query('SELECT body FROM team_goals WHERE workspace=? AND rowid<? ORDER BY rowid DESC LIMIT ?',this.workspace,cursor,limit+1)
        .map(r=>JSON.parse(String(r.body)) as WorkOrder);
    const hasMore=goals.length>limit;
    if (hasMore) goals.pop();
    const ids = goals.map(g=>g.id);
    const clause = ids.length ? 'AND goal IN ('+ids.map(()=>'?').join(',')+')' : 'AND 0';
    const events=this.query('SELECT id,at,goal,task,type,actor,detail FROM team_events WHERE workspace=? '+
      (cmd.goal?'AND goal=? ':'')+'ORDER BY id DESC LIMIT 100',this.workspace,...(cmd.goal?[cmd.goal]:[])) as unknown as Observation[];
    if (actor.role !== 'owner' || actor.id !== 'local-owner') {
      for (const event of events) {
        if (event.type.startsWith('bridge_')) event.detail = 'Bridge activity. Details stay in Desktop.';
        if (event.type.startsWith('coding_')) event.detail = 'Coding review updated.';
      }
    }
    return {version:1,workspace:this.workspace,actor,company:ws.companyName,globalPaused:ws.globalPaused,
      ...this.config(),now:this.clock(),seq:this.seq(),goals,hasMore,events,
      zone:ws.timezone,
      routines:this.rows('routines',"ORDER BY CASE WHEN state IN ('retired','finished') THEN 1 ELSE 0 END,rowid DESC LIMIT 80"),
      comments:this.query('SELECT id,goal,author,at,body AS text FROM team_comments WHERE workspace=? '+clause+
        ' ORDER BY rowid DESC LIMIT 100',this.workspace,...ids) as unknown as Summary['comments'],
      hires:this.rows('hires',"AND state='pending' ORDER BY rowid DESC LIMIT 30"),
      handoffs:this.rows('handoffs',clause+' ORDER BY rowid DESC',...ids),
      nextCursor:hasMore? Number(this.query('SELECT rowid FROM team_goals WHERE workspace=? AND id=?',this.workspace,ids.at(-1))[0].rowid):null,
      tasks:this.rows('tasks',clause,...ids),attempts:this.rows('attempts',clause+' ORDER BY started DESC',...ids),
      files:this.rows('files',clause,...ids),reviews:this.rows('reviews',clause+' ORDER BY revision DESC',...ids),
      service:!!this.query('SELECT 1 FROM team_leader WHERE singleton=1 AND until_ms>?',this.clock()).length};
  }
}
