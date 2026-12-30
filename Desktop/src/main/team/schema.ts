import type { MigrationStep } from '../db';

// Composite keys retain the company boundary even when records are imported.
// Tasks, approval payloads and immutable artifacts never share an external ID.
const scoped = 'workspace TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE';
export const teamSchema: MigrationStep = {
  version: 5, name: 'local_work_orders_v1',
  upSql: `
    CREATE TABLE team_config (${scoped} PRIMARY KEY, policy TEXT NOT NULL, staff TEXT NOT NULL, profiles TEXT NOT NULL);
    CREATE TABLE team_leader (singleton INTEGER PRIMARY KEY CHECK(singleton=1), owner TEXT NOT NULL, epoch INTEGER NOT NULL, until_ms INTEGER NOT NULL);
    CREATE TABLE team_goals (${scoped}, id TEXT NOT NULL, trigger_id TEXT NOT NULL, request_hash TEXT NOT NULL,
      status TEXT NOT NULL, priority INTEGER NOT NULL, updated INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id), UNIQUE(workspace,trigger_id));
    CREATE INDEX team_goals_recent ON team_goals(workspace,updated DESC);
    CREATE TABLE team_tasks (${scoped}, id TEXT NOT NULL, goal TEXT NOT NULL, duty TEXT NOT NULL, status TEXT NOT NULL,
      fence INTEGER NOT NULL, revision INTEGER NOT NULL, due INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id), UNIQUE(workspace,goal,duty),
      FOREIGN KEY(workspace,goal) REFERENCES team_goals(workspace,id) ON DELETE CASCADE);
    CREATE INDEX team_queue ON team_tasks(workspace,status,due);
    CREATE TABLE team_attempts (${scoped}, id TEXT NOT NULL, task TEXT NOT NULL, goal TEXT NOT NULL, fence INTEGER NOT NULL,
      revision INTEGER NOT NULL, status TEXT NOT NULL, started INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id), UNIQUE(workspace,task,fence),
      FOREIGN KEY(workspace,task) REFERENCES team_tasks(workspace,id) ON DELETE CASCADE);
    CREATE UNIQUE INDEX team_active ON team_attempts(workspace,task) WHERE status IN ('leased','running','unknown_remote');
    CREATE UNIQUE INDEX team_accepted ON team_attempts(workspace,task,revision) WHERE status='succeeded';
    CREATE INDEX team_cost_window ON team_attempts(workspace,started);
    CREATE TABLE team_files (${scoped}, id TEXT NOT NULL, task TEXT NOT NULL, goal TEXT NOT NULL, name TEXT NOT NULL,
      revision INTEGER NOT NULL, body TEXT NOT NULL, content TEXT NOT NULL, PRIMARY KEY(workspace,id),
      UNIQUE(workspace,task,revision,name), FOREIGN KEY(workspace,task) REFERENCES team_tasks(workspace,id) ON DELETE CASCADE);
    CREATE INDEX team_evidence ON team_files(workspace,goal);
    CREATE TABLE team_reviews (${scoped}, id TEXT NOT NULL, goal TEXT NOT NULL, revision INTEGER NOT NULL,
      state TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workspace,id), UNIQUE(workspace,goal,revision),
      FOREIGN KEY(workspace,goal) REFERENCES team_goals(workspace,id) ON DELETE CASCADE);
    CREATE UNIQUE INDEX team_pending ON team_reviews(workspace,goal) WHERE state='pending';
    CREATE TABLE team_events (id INTEGER PRIMARY KEY AUTOINCREMENT, ${scoped}, at INTEGER NOT NULL,
      goal TEXT NOT NULL, task TEXT NOT NULL, type TEXT NOT NULL, actor TEXT NOT NULL, detail TEXT NOT NULL);
    CREATE INDEX team_events_seq ON team_events(workspace,id);
  `,
  downSql: `DROP TABLE team_events; DROP TABLE team_reviews; DROP TABLE team_files;
    DROP TABLE team_attempts; DROP TABLE team_tasks; DROP TABLE team_goals;
    DROP TABLE team_leader; DROP TABLE team_config;`,
};

// Owners can recover assignments without mutating the plan or losing evidence.
export const rosterSchema:MigrationStep={
  version:6,name:'work_order_roster_and_handoffs',
  upSql:`
    CREATE TABLE team_staff_versions (${scoped}, employee TEXT NOT NULL, version INTEGER NOT NULL,
      body TEXT NOT NULL,PRIMARY KEY(workspace,employee,version));
    CREATE TABLE team_hires (${scoped}, id TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id));
    CREATE INDEX team_hire_requests ON team_hires(workspace,state);
    CREATE TABLE team_handoffs (${scoped}, id TEXT NOT NULL, goal TEXT NOT NULL, task TEXT NOT NULL,
      revision INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workspace,id), UNIQUE(workspace,task,revision),
      FOREIGN KEY(workspace,task) REFERENCES team_tasks(workspace,id) ON DELETE CASCADE);
    CREATE INDEX team_handoff_history ON team_handoffs(workspace,goal);
  `,
  downSql:'DROP TABLE team_handoffs; DROP TABLE team_hires; DROP TABLE team_staff_versions;',
};

export const routineSchema:MigrationStep={
  version:7,name:'work_order_local_routines',
  upSql:`
    CREATE TABLE team_budget_changes (${scoped}, digest TEXT NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL,
      body TEXT NOT NULL, PRIMARY KEY(workspace,digest));
    CREATE TABLE team_routines (${scoped}, id TEXT NOT NULL, goal TEXT NOT NULL, revision INTEGER NOT NULL,
      state TEXT NOT NULL, next INTEGER, mode TEXT NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id), UNIQUE(workspace,digest),
      FOREIGN KEY(workspace,goal) REFERENCES team_goals(workspace,id) ON DELETE CASCADE);
    CREATE INDEX team_due ON team_routines(workspace,state,next);
    CREATE INDEX team_wake_source ON team_routines(workspace,state,goal,mode);
    CREATE TABLE team_occurrences (${scoped}, routine TEXT NOT NULL, event TEXT NOT NULL,
      at INTEGER NOT NULL, job TEXT, reason TEXT NOT NULL, PRIMARY KEY(workspace,routine,event),
      FOREIGN KEY(workspace,routine) REFERENCES team_routines(workspace,id) ON DELETE CASCADE);
    CREATE INDEX team_occurrence_rate ON team_occurrences(workspace,routine,at);
    CREATE TABLE team_comments (${scoped}, id TEXT NOT NULL, goal TEXT NOT NULL, at INTEGER NOT NULL,
      author TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workspace,id),
      FOREIGN KEY(workspace,goal) REFERENCES team_goals(workspace,id) ON DELETE CASCADE);
    CREATE INDEX team_comment_history ON team_comments(workspace,goal,at);
  `,
  downSql:'DROP TABLE team_comments; DROP TABLE team_occurrences; DROP TABLE team_routines; DROP TABLE team_budget_changes;',
};

export const runtimeSchema:MigrationStep={
  version:8,name:'work_order_runtime_routing_and_coding_grants',
  upSql:`
    CREATE TABLE team_routing_history (${scoped}, id TEXT NOT NULL, domain TEXT NOT NULL,
      candidate_id TEXT NOT NULL, verified_ok INTEGER NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id));
    CREATE INDEX team_routing_lookup ON team_routing_history(workspace,domain,candidate_id,at DESC);
    CREATE TABLE team_project_grants (${scoped}, id TEXT NOT NULL, project_id TEXT NOT NULL,
      state TEXT NOT NULL, expires_at INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id), UNIQUE(workspace,digest));
    CREATE INDEX team_grant_scope ON team_project_grants(workspace,project_id,state);
    CREATE TABLE team_coding_jobs (${scoped}, id TEXT NOT NULL, grant_id TEXT NOT NULL,
      status TEXT NOT NULL, head_sha TEXT, diff_digest TEXT NOT NULL, updated INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(workspace,id),
      FOREIGN KEY(workspace,grant_id) REFERENCES team_project_grants(workspace,id) ON DELETE CASCADE);
    CREATE INDEX team_coding_recent ON team_coding_jobs(workspace,status,updated DESC);
  `,
  downSql:'DROP TABLE team_coding_jobs; DROP TABLE team_project_grants; DROP TABLE team_routing_history;',
};

export const bridgeAndPortabilitySchema:MigrationStep={
  version:9,name:'work_order_paperclip_bridge_and_skills',
  upSql:`
    CREATE TABLE team_bridge_config (${scoped} PRIMARY KEY, state TEXT NOT NULL, updated INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE team_bridge_bindings (${scoped}, id TEXT NOT NULL, kind TEXT NOT NULL, local_id TEXT NOT NULL,
      remote_id TEXT NOT NULL, authority TEXT NOT NULL, revision INTEGER NOT NULL, state TEXT NOT NULL,
      updated INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workspace,id));
    CREATE INDEX team_bridge_lookup ON team_bridge_bindings(workspace,remote_id,kind);
    CREATE TABLE team_bridge_inbox (${scoped}, event_id TEXT NOT NULL, binding_id TEXT NOT NULL,
      revision INTEGER NOT NULL, payload_hash TEXT NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL,
      PRIMARY KEY(workspace,event_id));
    CREATE TABLE team_bridge_outbox (${scoped}, id TEXT NOT NULL, event_id TEXT NOT NULL, state TEXT NOT NULL,
      updated INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workspace,id), UNIQUE(workspace,event_id));
    CREATE TABLE team_skills (${scoped}, id TEXT NOT NULL, slug TEXT NOT NULL, version INTEGER NOT NULL,
      state TEXT NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workspace,id), UNIQUE(workspace,slug,version));
    CREATE INDEX team_skills_active ON team_skills(workspace,state,slug);
  `,
  downSql:'DROP TABLE team_skills; DROP TABLE team_bridge_outbox; DROP TABLE team_bridge_inbox; DROP TABLE team_bridge_bindings; DROP TABLE team_bridge_config;',
};
