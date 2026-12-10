"use strict";
const { chromium } = require("playwright");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const html = fs.readFileSync(path.join(__dirname, "../public/index.html"));
(async () => {
  const server = http.createServer((req,res) => {
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"});
    res.end(html);
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    for (const [name,width,height] of [["desktop",1440,900],["mobile",390,844]]) {
      const page = await browser.newPage({viewport:{width,height},isMobile:name==="mobile",hasTouch:name==="mobile"});
      const errors = [];
      page.on("pageerror",err=>errors.push(String(err)));
      await page.goto("http://127.0.0.1:"+server.address().port);
      await page.locator("#mode-auto").click();
      await page.locator("#players").fill("とても長い名前の選手・アルファベットABCDEFGHIJKLMNOPQRSTUVWXYZ\nB\nC\nD\nE\nF\nG\nH");
      await page.locator("#team-count").fill("4");
      await page.locator("#shuffle").click();
      assert.equal(await page.locator(".preview-card").count(),4);
      await page.locator("#competition-format").selectOption("tournament");
      await page.locator("#rank-limit").fill("3");
      await page.locator("#rank-limit").blur();
      await page.locator("#reset-score").fill("2");
      await page.locator("#target-score").fill("5");
      assert.ok(await page.locator("#competition-preview .bracket").count()>1);
      const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
      assert.ok(await noOverflow(),name+" setup must not overflow");
      await page.locator("#start-game").click();
      const buttons=page.locator("#match-switcher .match-list button");
      assert.equal(await buttons.count(),2);
      await page.getByRole("button",{name:"2点",exact:true}).click();
      await buttons.nth(1).click();
      await page.getByRole("button",{name:"3点",exact:true}).click();
      await page.reload();
      assert.ok((await page.locator("#scoreboard .score").allTextContents()).includes("3"));
      assert.equal(await buttons.count(),2);
      await buttons.nth(0).click();
      assert.ok((await page.locator("#scoreboard .score").allTextContents()).includes("2"));
      await page.locator("#undo").click();
      assert.ok((await page.locator("#scoreboard .score").allTextContents()).every(x=>x==="0"));
      await page.getByRole("button",{name:"5点",exact:true}).click();
      await page.locator("#next-game").click();
      assert.ok((await page.locator("#scoreboard .score").allTextContents()).includes("3"));
      assert.ok(await noOverflow(),name+" game must not overflow");
      await page.screenshot({path:"browser-"+name+".png",fullPage:true});
      await page.locator("#edit-teams").click({force:true});
      // The existing confirmation protects the unfinished tournament.
      await page.evaluate(()=>{window.confirm=()=>true;});
      if(await page.locator("#edit-teams").isVisible())await page.locator("#edit-teams").click();
      await page.locator("#competition-format").selectOption("league");
      assert.equal(await page.locator("#competition-preview .matrix tr").count(),5);
      await page.locator("#start-game").click();
      assert.equal(await page.locator("#event-panel .matrix tr").count(),5);
      assert.ok(await noOverflow(),name+" league must not overflow");
      assert.deepEqual(errors,[],name+" browser errors");
      await page.close();
      console.log(name+" browser checks passed");
    }
  } finally {
    if(browser)await browser.close();
    server.close();
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
