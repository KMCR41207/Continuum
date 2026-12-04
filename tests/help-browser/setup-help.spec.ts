import {test,expect} from '@playwright/test';

test('public help explains install, permissions and private setup without requiring sign-in',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/help');
 await expect(page.getByRole('heading',{level:1})).toContainText('Connect your tools');
 await expect(page.locator('#help-install pre')).toContainText('npm install -g "@manicharan.reddy/continuum@0.3.0"');
 await expect(page.locator('#help-project')).toContainText('Retrieval and Writing');
 await expect(page.locator('#help-connect')).toContainText('configure-storage');
 await expect(page.locator('#help-connect')).toContainText('/hooks');
 await expect(page.locator('#help-verify')).toContainText('asynchronous');
 await expect(page.locator('#help-troubleshoot')).toContainText('npm config set fund false');
 await page.getByRole('link',{name:'3. Install',exact:true}).click();
 await expect(page).toHaveURL(/#help-install$/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(errors).toEqual([]);
});

test('captioned walkthrough is a playable video with actual duration and complete cues',async({page,request})=>{
 await page.goto('/help');
 const video=page.getByLabel('Continuum setup walkthrough',{exact:true});
 await expect(video).toHaveAttribute('controls','');
 await expect(video).toHaveAttribute('preload','none');
 const response=await request.get('/help/continuum-setup-0.3.0.vtt');expect(response.ok()).toBe(true);
 const captions=await response.text();expect(captions).toMatch(/^WEBVTT/);expect(captions).toContain('private');expect(captions).not.toMatch(/ctm_[a-f0-9]{64}/);
 await video.evaluate((el:HTMLVideoElement)=>{el.preload='metadata';el.load();});
 await expect.poll(()=>video.evaluate((el:HTMLVideoElement)=>Number.isFinite(el.duration)?el.duration:0)).toBeGreaterThan(30);
 const duration=await video.evaluate((el:HTMLVideoElement)=>el.duration);
 const seconds=(s:string)=>s.split(':').reduce((sum,n)=>sum*60+Number(n),0);
 const cues=[...captions.matchAll(/(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})/g)];
 expect(cues.length).toBeGreaterThanOrEqual(6);
 for(const cue of cues){expect(seconds(cue[2])).toBeGreaterThan(seconds(cue[1]));expect(seconds(cue[2])).toBeLessThanOrEqual(duration+0.1);}
 expect(await video.evaluate((el:HTMLVideoElement)=>el.videoWidth)).toBe(1280);
});

test('extension downloads return archives and documentation uses public installation',async({page,request})=>{
 for(const browser of ['chrome','firefox']) {
  const r=await request.get(`/downloads/continuum-${browser}-0.2.5.zip`);expect(r.ok()).toBe(true);
  const bytes=await r.body();expect(bytes.subarray(0,2).toString()).toBe('PK');
 }
 await page.goto('/docs#ide');
 await expect(page.locator('#ide pre')).toContainText('npm install -g');
 await expect(page.locator('#ide pre')).not.toContainText('node server/cli.ts');
 await expect(page.getByRole('link',{name:/Watch the setup video/})).toHaveAttribute('href','/help');
});

test('each setup has its own captioned recording and matching written instructions',async({page,request})=>{
 await page.goto('/help');
 const tutorials=[['extension','Browser extension setup'],['mcp','MCP and IDE setup'],['connectors','Scoped connector setup']];
 for(const [id,title] of tutorials){
  const section=page.locator(`#video-${id}`);
  await page.getByRole('navigation',{name:'Setup videos',exact:true}).getByRole('link',{name:title,exact:true}).click();
  const video=section.getByLabel(`${title} walkthrough`,{exact:true});
  await expect(video).toHaveAttribute('preload','none');
  await expect(video).toHaveAttribute('controls','');
  await expect(video.locator('source')).toHaveAttribute('src',`/help/continuum-${id}-setup-0.3.0.webm`);
  await expect(video.locator('track')).toHaveAttribute('kind','captions');
  await section.getByText('Read the step-by-step instructions',{exact:true}).click();
  await expect(section.locator('details li')).toHaveCount(5);
  await expect(section.getByRole('link',{name:/Open .* in Tools setup/})).toHaveAttribute('href',`/app/tools?tool=${id}`);
  const captions=await request.get(`/help/continuum-${id}-setup-0.3.0.vtt`);expect(captions.ok()).toBe(true);
  const text=await captions.text();expect(text).toMatch(/^WEBVTT/);expect(text).not.toMatch(/ctm_[a-f0-9]{64}/);
  await video.scrollIntoViewIfNeeded();
  await video.evaluate(async(el:HTMLVideoElement)=>{el.muted=true;await el.play();});
  await expect.poll(()=>video.evaluate((el:HTMLVideoElement)=>({width:el.videoWidth,error:el.error?.message||null})),{timeout:20000}).toEqual({width:1280,error:null});
  await expect.poll(()=>video.evaluate((el:HTMLVideoElement)=>el.currentTime),{timeout:20000}).toBeGreaterThan(0);
  await video.evaluate((el:HTMLVideoElement)=>el.pause());
  const duration=await video.evaluate((el:HTMLVideoElement)=>el.duration);expect(duration).toBeGreaterThan(30);
  const seconds=(s:string)=>s.split(':').reduce((sum,n)=>sum*60+Number(n),0);
  const cues=[...text.matchAll(/(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})/g)];expect(cues.length).toBeGreaterThanOrEqual(5);
  for(const cue of cues){expect(seconds(cue[2])).toBeGreaterThan(seconds(cue[1]));expect(seconds(cue[2])).toBeLessThanOrEqual(duration+0.1);}
  const poster=await request.get(`/help/continuum-${id}-setup-0.3.0-poster.jpg`);expect(poster.ok()).toBe(true);expect((await poster.body()).subarray(0,2).toString('hex')).toBe('ffd8');
 }
 await expect(page.locator('#video-extension')).toContainText('project picker also needs Retrieval');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
