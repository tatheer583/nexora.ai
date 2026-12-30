import React, {useMemo} from 'react';
import {Board} from './Board';
import type {TeamCommand,TeamClient} from '../shared/team';

export function DesktopTeam({workspace}:{workspace:string}) {
  const client=useMemo<TeamClient>(()=>({
    async request<C extends TeamCommand>(cmd:C){
      const res=await window.nexora.team.request(workspace,cmd);
      if('error' in res)throw Error(res.error);
      return res.data;
    },
    subscribe(refresh){
      const timer=window.setInterval(()=>{if(!document.hidden)refresh();},1800);
      return ()=>clearInterval(timer);
    },
  }),[workspace]);
  return <Board key={workspace} client={client} desktop/>;
}
