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
    return new Function("document","localStorage","window",script+`\nreturn {createEvent,advanceEvent,standings,replayGame,startGame,advanceMatch,switchMode,registerAction,replay,save,load,renderView,get state(){return state},byId};`)(document,localStorage,window);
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
  return checks;
}
console.log("Passed "+runTests(fs.readFileSync(path.join(__dirname,"../public/index.html"),"utf8"))+" checks");
