"use strict";
const fs=require("node:fs");
const path=require("node:path");
function runTests(html){
  let checks=0;
  function check(condition,message){if(!condition)throw Error(message);checks++;}
  // Minimal DOM doubles for application integration; not a browser layout test.
  class Node {
    constructor(){this.children=[];this.queries=new Map();this.events={};this.dataset={};this._value="";this.open=false;}
    get value(){return this._value;}set value(v){this._value=String(v);}
    get firstElementChild(){return this.children[0]||this.querySelector("first");}
    get lastElementChild(){return this.children[this.children.length-1];}
    get content(){return this.querySelector("content");}
    querySelector(q){if(!this.queries.has(q))this.queries.set(q,new Node());return this.queries.get(q);}
    cloneNode(){return new Node();}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    setAttribute(){}focus(){}select(){}
    addEventListener(type,fn){this.events[type]=fn;}
    fire(type){this.events[type]?.({preventDefault(){}});}
  }
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  let data=null;
  function boot(){
    const nodes=new Map();
    const document={createElement:()=>new Node(),getElementById:id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);}};
    const localStorage={getItem:()=>data,setItem:(_,v)=>{data=v;}};
    const window={addEventListener(){},confirm(){return true;}};
    return new Function("document","localStorage","window",script+`\nreturn {createEvent,advanceEvent,standings,replayGame,startGame,advanceMatch,selectMatch,changeRankLimit,availableMatches,tournamentPlan,chooseFormat,chooseRank,switchMode,registerAction,replay,save,load,renderView,get state(){return state},byId};`)(document,localStorage,window);
  }
  let app=boot();
  const {createEvent,advanceEvent,standings,replayGame}=app;
  const entrants=n=>Array.from({length:n},(_,i)=>({name:"P"+i,members:[]}));
  for(let n=2;n<=20;n++)for(let limit=1;limit<=n;limit++){
    const e=createEvent("tournament",entrants(n),limit);
    let count=0;
    while(e.current){check(++count<500,"tournament terminates");const {ids}=e.current;e.results.push({ids,winner:ids[0],scores:[50,20]});advanceEvent(e);}
    const rows=standings(e);check(rows.length===limit&&rows.every((a,i)=>a.rank===i+1)&&new Set(rows.map(x=>x.id)).size===limit,"placement "+n+"/"+limit);
  }
  for(let n=2;n<=20;n++){
    const e=createEvent("league",entrants(n),n),pairs=new Set();
    while(e.current){const {ids}=e.current;pairs.add(ids.slice().sort((a,b)=>a-b).join(","));e.results.push({ids,winner:ids[0],scores:[50,20]});advanceEvent(e);}
    check(pairs.size===n*(n-1)/2&&e.results.length===pairs.size&&standings(e).every(a=>a.played===n-1),"league "+n);
  }
  const tie=createEvent("league",entrants(3),1);
  tie.results=[{ids:[0,1],winner:0,scores:[50,20]},{ids:[1,2],winner:1,scores:[50,20]},{ids:[2,0],winner:2,scores:[50,20]}];
  check(standings(tie).every(a=>a.rank===1),"league exact ties");
  const base={names:["A","B","C"],mode:"individual",assignments:[],gameRules:{targetScore:5,resetScore:2,missLimit:2},rankLimit:2,actions:[]};
  let g=replayGame({...base,actions:[{type:"throw",points:5},{type:"throw",points:5}]});
  check(g.ended&&g.teams[0].rank===1&&g.teams[1].rank===2,"multi-rank");
  g=replayGame({...base,actions:[{type:"throw",points:2},{type:"order",order:[1,0,2]},{type:"throw",points:3}]});
  check(g.teams[1].score===3&&g.active.index===0,"reorder preserves scores");
  g=replayGame({...base,rankLimit:3,actions:[{type:"throw",points:5},{type:"throw",points:0},{type:"throw",points:0},{type:"throw",points:0}]});
  check(g.ended&&g.teams[2].rank===2&&g.teams[1].rank===3&&g.teams[1].out,"elimination placement");
  app.state.manualNames=["Team A","Team B"];app.switchMode("individual");
  app.state.manualNames=["A","B","C","D","E"];app.switchMode("manual");
  check(app.state.manualNames[0]==="Team A","team roster separate");
  app.switchMode("individual");
  check(app.state.manualNames.length===5,"individual roster separate");
  app.state.format="tournament";app.state.rankLimit=5;
  app.byId("target-score").value="5";app.byId("reset-score").value="2";app.startGame();
  app.registerAction({type:"throw",points:2});app.registerAction({type:"order",order:[1,0]});
  app=boot();check(app.replay().teams[0].score===2&&app.replay().order[0]===1,"reload active game and order");
  app.byId("undo").fire("click");check(app.replay().order[0]===0&&app.replay().teams[0].score===2,"undo after reload");
  let rounds=0;
  while(!app.state.event.finished){
    check(++rounds<30,"app tournament termination");
    while(!app.replay().ended){const score=app.replay().active.score;app.registerAction({type:"throw",points:5-score});}
    app.advanceMatch();app=boot();
  }
  check(standings(app.state.event).length===5&&app.state.event.results.length>0,"app tournament final reload");
  app.byId("edit-teams").fire("click");app.state.format="league";app.state.rankLimit=3;app.startGame();
  while(!app.state.event.finished){app.registerAction({type:"throw",points:5});app.advanceMatch();}
  check(app.state.event.results.length===10,"app league complete");
  data=JSON.stringify({names:["Old A","Old B"],started:true,throws:[3,4],mode:"manual",missLimit:3,targetScore:50,resetScore:25});
  app=boot();check(app.replay().teams[0].score===3&&app.replay().teams[1].score===4&&app.state.rankLimit===1&&app.state.format==="single","legacy restore");
  data=null;app=boot();app.switchMode("individual");app.state.manualNames=["A","B","C","D"];app.state.format="tournament";app.state.rankLimit=1;
  app.byId("target-score").value="5";app.byId("reset-score").value="2";app.startGame();
  const first=app.state.event.current.id,second=app.availableMatches(app.state.event)[0].id;
  app.registerAction({type:"throw",points:2});check(app.selectMatch(second),"parallel select");app.registerAction({type:"throw",points:3});
  app.byId("game-target-score").value="6";app.byId("game-reset-score").value="2";app.byId("game-miss-limit").value="3";app.byId("game-rules-form").fire("submit");
  app=boot();check(app.state.event.current.id===second&&app.replay().teams[0].score===3&&app.replay().rules.targetScore===6,"parallel reload");
  check(app.selectMatch(first)&&app.replay().teams[0].score===2&&app.replay().rules.targetScore===5,"isolated scores and rules");
  app.registerAction({type:"skip"});app.registerAction({type:"throw",points:3});app.advanceMatch();
  check(app.state.event.current.id===second&&app.replay().teams[0].score===3,"other game preserved on commit");
  app.registerAction({type:"skip"});app.registerAction({type:"throw",points:3});app.advanceMatch();
  check(app.state.event.matches.filter(m=>m.groupId==="TW").length===1,"final generated");
  check(app.changeRankLimit(3)&&app.state.event.matches.some(m=>m.groupId==="TL"&&m.status==="ready"),"third place added");
  check(app.changeRankLimit(1)&&app.state.event.matches.some(m=>m.groupId==="TL"&&m.status==="paused"),"third place paused");
  app.changeRankLimit(3);const third=app.state.event.matches.find(m=>m.groupId==="TL");app.selectMatch(third.id);app.changeRankLimit(1);
  check(third.status==="active","in-progress placement retained");app.registerAction({type:"throw",points:5});app.advanceMatch();
  check(app.state.event.results.some(m=>m.id===third.id),"out-of-scope result retained");
  data=null;app=boot();app.switchMode("individual");app.state.manualNames=["A","B","C"];app.state.rankLimit=1;app.byId("target-score").value="5";app.byId("reset-score").value="2";app.startGame();
  app.registerAction({type:"throw",points:5});check(app.replay().ended,"single first place");app.changeRankLimit(2);check(!app.replay().ended&&app.replay().teams[0].rank===1,"single extension preserves winner");
  app.registerAction({type:"throw",points:2});app.changeRankLimit(1);check(app.replay().ended&&app.replay().teams[1].score===2,"single shrink preserves throws");
  app=boot();check(app.replay().teams[1].score===2&&app.replay().ended,"single rank reload");
  const eight=createEvent("tournament",entrants(8),8);
  for(const id of ["T-1","T-2"]){const m=eight.matches.find(x=>x.id===id);eight.results.push({id,ids:m.ids,winner:m.ids[0],scores:[50,10]});advanceEvent(eight);}
  check(eight.matches.some(m=>m.id==="TW-1"&&m.status==="ready"),"next match ready before unrelated quarterfinals");
  check(!eight.matches.some(m=>m.id==="TW-2"),"unresolved dependency not startable");
  const lg=createEvent("league",entrants(5),5);lg.current.status="active";
  check(app.availableMatches(lg).every(m=>m.ids.every(id=>!lg.current.ids.includes(id))),"busy participant excluded");
  check(lg.matches.length===10,"odd league has ten unique matches");
  data=JSON.stringify({names:["A","B","C"],started:true,actions:[{type:"throw",points:5}],rankLimit:1,format:"single",mode:"individual",gameRules:{targetScore:5,resetScore:2,missLimit:3},targetScore:5,resetScore:2,missLimit:3});
  app=boot();app.changeRankLimit(2);check(app.replay().teams[0].rank===1&&!app.replay().ended,"legacy single rank extension");
  data=JSON.stringify({names:["P2","P3"],started:true,actions:[{type:"throw",points:2}],rankLimit:3,format:"tournament",mode:"individual",gameRules:{targetScore:5,resetScore:2,missLimit:3},targetScore:5,resetScore:2,missLimit:3,event:{format:"tournament",entrants:entrants(4),limit:3,results:[{ids:[0,1],winner:0,scores:[5,2]}],placements:[],groups:[],group:{rank:1,bye:null,start:0},pending:[],current:{ids:[2,3],label:"1〜4位決定戦"},finished:false}});
  app=boot();check(app.state.event.version===2&&app.state.event.results.length===1&&app.state.event.current.id==="T-2"&&app.replay().teams[0].score===2,"legacy tournament restore");
  // Complete tournaments with varied completion order and winner selection.
  for(let n=2;n<=20;n++){
    const e=createEvent("tournament",entrants(n),n);
    let step=0;
    while(!e.finished){
      const candidates=app.availableMatches(e);
      check(candidates.length>0,"no tournament deadlock "+n);
      const m=candidates[(step*7+3)%candidates.length];
      e.results.push({id:m.id,ids:m.ids,winner:m.ids[step%2],scores:step%2?[12,50]:[50,12]});
      advanceEvent(e);check(++step<500,"out-of-order termination");
    }
    check(standings(e).length===n&&new Set(standings(e).map(x=>x.id)).size===n,"out-of-order full ranking "+n);
  }
  for(let n=2;n<=20;n++)for(let limit=1;limit<=n;limit++){
    const e=createEvent("tournament",entrants(n),limit),planned=app.tournamentPlan(e);
    const ids=planned.rounds.flat().flatMap(g=>g.matches.map(m=>m.id));
    check(new Set(ids).size===ids.length,"preview stable match IDs");
    while(e.current){const m=e.current;e.results.push({id:m.id,ids:m.ids,winner:m.ids[0],scores:[50,20]});advanceEvent(e);}
    check(planned.matchCount===e.results.length,"preview match count "+n+"/"+limit);
  }
  data=null;app=boot();app.switchMode("individual");app.state.manualNames=["A","B","C","D"];app.chooseFormat("tournament");app.chooseRank(3);
  check(app.state.rankLimit===3&&app.state.format==="tournament","choice controls update state");
  const plan=app.tournamentPlan(createEvent("tournament",entrants(4),3));
  check(plan.matchCount===4&&plan.rounds[1].length===2,"4-person final and third place");
  check(plan.nodes.get("TW-1").sources.every(s=>s.kind==="win")&&plan.nodes.get("TL-1").sources.every(s=>s.kind==="loss"),"winner and loser source links");
  const limited=app.tournamentPlan(createEvent("tournament",entrants(8),1));
  const complete=app.tournamentPlan(createEvent("tournament",entrants(8),8));
  check([...limited.nodes].every(([id,m])=>complete.nodes.get(id).label===m.label),"match numbers remain stable when rank range changes");
  return checks;
}
console.log("Passed "+runTests(fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8"))+" checks");
