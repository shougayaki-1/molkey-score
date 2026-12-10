"use strict";
const { chromium } = require("playwright");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const html=fs.readFileSync(path.join(__dirname,"../public/index.html"));
const baseline=process.env.BASELINE_REF?execFileSync("git",["show",process.env.BASELINE_REF+":public/index.html"]):null;
const devices=[["desktop",1440,900,false],["tablet",820,1180,true],["mobile",390,844,true]];
const names=["チーム A","チーム B","チーム C","チーム D"];
const noOverflow=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
async function roster(page,items){
  for(let i=2;i<items.length;i++)await page.locator("#add-team").click();
  for(let i=0;i<items.length;i++)await page.locator("#team-fields input").nth(i).fill(items[i]);
}
async function capture(page,name,phase){
  await page.screenshot({path:"browser-"+phase+"-"+name+"-setup.png",fullPage:true});
  await page.locator("#competition-preview").screenshot({path:"browser-"+phase+"-"+name+"-bracket.png"});
}
(async()=>{
  const server=http.createServer((req,res)=>{
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
    res.end(req.url==="/before"&&baseline?baseline:html);
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const url="http://127.0.0.1:"+server.address().port;
    for(const [name,width,height,mobile] of devices){
      if(baseline){
        const before=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
        await before.goto(url+"/before");await roster(before,names);
        await before.locator("#competition-format").selectOption("tournament");
        await before.locator("#rank-limit").fill("3");await before.locator("#rank-limit").blur();
        await capture(before,name,"before");await before.close();
      }
      const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
      const errors=[];page.on("pageerror",err=>errors.push(String(err)));
      page.on("dialog",dialog=>dialog.accept());
      await page.goto(url+"/after");await roster(page,names);
      await page.locator("#format-tournament").click();
      assert.equal(await page.locator("#format-tournament").getAttribute("aria-pressed"),"true");
      assert.equal(await page.locator("#competition-preview .bracket-card").count(),3);
      await page.locator("#rank-third").click();
      assert.equal(await page.locator("#competition-preview .bracket-card").count(),4);
      assert.ok((await page.locator("#preview-summary").innerText()).includes("4試合"));
      assert.equal(await page.locator("#rank-third").getAttribute("aria-pressed"),"true");
      assert.ok((await page.locator('[data-match-id="TW-1"] .match-entrants').innerText()).includes("試合 1の勝者"));
      assert.ok((await page.locator('[data-match-id="TL-1"] .match-entrants').innerText()).includes("試合 1の敗者"));
      assert.ok((await page.locator('[data-match-id="T-1"] .route-win').innerText()).includes("試合 3"));
      assert.ok((await page.locator('[data-match-id="T-1"] .route-loss').innerText()).includes("試合 4"));
      const rounds=await page.locator("#competition-preview .bracket-round").evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width};}));
      if(width>=900){assert.ok(rounds[1].x>rounds[0].x+rounds[0].w-1&&Math.abs(rounds[1].y-rounds[0].y)<2,name+" horizontal rounds");}
      else{assert.ok(rounds[1].y>rounds[0].y&&Math.abs(rounds[1].x-rounds[0].x)<2,name+" vertical rounds");}
      assert.ok(await noOverflow(page),name+" setup overflow");
      await capture(page,name,"after");
      await page.locator("#team-fields input").first().fill("変更した長いチーム名ABCDEFGHIJKLMNOPQRSTUVWXYZ");
      assert.ok((await page.locator('[data-match-id="T-1"] .match-entrants').innerText()).includes("変更した長いチーム名"));
      await page.locator("#rank-first").click();assert.equal(await page.locator("#competition-preview .bracket-card").count(),3);
      await page.locator("#rank-third").click();
      await page.locator("#mode-auto").click();
      await page.locator("#players").fill("とても長い選手名ABCDEFGHIJKLMNOPQRSTUVWXYZ\nB\nC\nD\nE\nF\nG\nH");
      await page.locator("#team-count").fill("4");
      assert.equal(await page.locator("#competition-preview .bracket-card").count(),3);
      await page.locator("#shuffle").click();assert.equal(await page.locator(".preview-card").count(),4);
      await page.locator("#rank-third").click();
      await page.locator("#advanced-settings summary").click();
      await page.locator("#reset-score").fill("2");await page.locator("#target-score").fill("5");
      await page.locator("#start-game").click();
      const buttons=page.locator("#match-switcher .match-list button");
      assert.equal(await buttons.count(),2);
      await page.getByRole("button",{name:"2点",exact:true}).click();await buttons.nth(1).click();
      await page.getByRole("button",{name:"3点",exact:true}).click();await page.reload();
      assert.ok((await page.locator("#scoreboard .score").allTextContents()).includes("3"));
      await buttons.nth(0).click();assert.ok((await page.locator("#scoreboard .score").allTextContents()).includes("2"));
      await page.locator("#undo").click();assert.ok((await page.locator("#scoreboard .score").allTextContents()).every(x=>x==="0"));
      await page.getByRole("button",{name:"5点",exact:true}).click();await page.locator("#next-game").click();
      assert.ok((await page.locator("#scoreboard .score").allTextContents()).includes("3"));
      assert.ok(await noOverflow(page),name+" game overflow");
      await page.screenshot({path:"browser-after-"+name+"-game.png",fullPage:true});
      await page.locator("#edit-teams").click();
      await page.locator("#format-league").click();
      assert.equal(await page.locator("#competition-preview .matrix tr").count(),5);
      assert.ok((await page.locator("#preview-summary").innerText()).includes("6試合"));
      await page.locator("#start-game").click();
      assert.equal(await page.locator("#event-panel .matrix tr").count(),5);
      assert.ok(await noOverflow(page),name+" league overflow");
      assert.deepEqual(errors,[],name+" page errors");
      await page.close();
      console.log(name+" browser checks passed");
    }
  }finally{if(browser)await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
