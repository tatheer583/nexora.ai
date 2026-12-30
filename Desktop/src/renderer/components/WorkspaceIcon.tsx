import React from 'react';

// Simple stroke icons keep navigation consistent across operating systems and themes.
const shapes = {
  team: 'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4M6 16v-4h12v4',
  chat: 'M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8l-6 3v-3.7A3 3 0 0 1 3 15V7a3 3 0 0 1 3-3Z M8 9h8 M8 13h5',
  workflow: 'M3 3h6v6H3z M15 15h6v6h-6z M15 3h6v6h-6z M9 6h6 M6 9v6a3 3 0 0 0 3 3h6',
  approvals: 'M9 5H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-4 M9 3h6v4H9z M8 14l3 3 5-6',
  employees: 'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M3 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1 M18 5a4 4 0 0 1 0 7 M20 15q2 1 2 5',
  usage: 'M4 3v17h17 M9 16v-5 M14 16V5 M19 16V8',
  connections: 'M8 12l-2 2a4 4 0 0 0 5.7 5.7l3-3a4 4 0 0 0 0-5.7 M16 12l2-2a4 4 0 0 0-5.7-5.7l-3 3a4 4 0 0 0 0 5.7',
  sales: 'M3 17l6-6 4 4 8-9 M14 6h7v7',
  projects: 'M3 7V5a1 1 0 0 1 1-1h6l3 3h7a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z M3 10h18',
  finance: 'M4 6l14-3v4 M20 7H5a2 2 0 0 1-2-2v13a2 2 0 0 0 2 2h15V7Z M20 11h-5v5h5',
  knowledge: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
  activity: 'M2 12h4l4-9 4 18 4-9h4',
  settings: 'M3 7h4m5 0h9 M3 17h9m5 0h4 M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  panel: 'M3 4h18v16H3z M9 4v16',
  offline: 'M4 4h16v12H4z M8 20h8 M12 16v4',
  model: 'M3 7l9-5 9 5v10l-9 5-9-5V7Z M3 7l9 5 9-5 M12 12v10',
  colab: 'M9 5H8a2 2 0 0 0-2 2v3l-3 2 3 2v3a2 2 0 0 0 2 2h1 M15 5h1a2 2 0 0 1 2 2v3l3 2-3 2v3a2 2 0 0 1-2 2h-1',
  next: 'M4 12h16 M13 5l7 7-7 7',
  back: 'M20 12H4 M11 5l-7 7 7 7',
  locks: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  plus: 'M4 12h16 M12 4v16',
  send: 'M12 21V4 M5 11l7-7 7 7',
  attach: 'M8 12l7-7a4 4 0 0 1 6 6l-9 9a6 6 0 0 1-8-8l9-9 M17 9l-8 8a2 2 0 0 1-3-3l8-8',
  down: 'M5 9l7 7 7-7',
  guide: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9 9a3 3 0 1 1 5 2.3Q12 12 12 14 M12 17v.1',
} as const;

export function WorkspaceIcon({ name, size = 17 }: { name: keyof typeof shapes; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round">
      <path d={shapes[name]} />
    </svg>
  );
}
