import { expect, test } from '@playwright/test';

const projects=[
  {profile:'pure-vx',port:4321,title:/PP5 Pure|PP5 Pure|Pure/i},
  {profile:'react',port:4322,title:/PP5 React|React/i},
  {profile:'vue',port:4323,title:/PP5 Vue|Vue/i},
  {profile:'svelte',port:4324,title:/PP5 Svelte|Svelte/i}
];

for(const project of projects){
  test(`${project.profile} [production-artifact-browser]`,async({page})=>{
    const failures:string[]=[];
    page.on('console',(message)=>{if(message.type()==='error')failures.push(`console.error: ${message.text()}`);});
    page.on('pageerror',(error)=>failures.push(`pageerror: ${error.message}`));
    page.on('requestfailed',(request)=>failures.push(`requestfailed: ${request.url()} ${request.failure()?.errorText??''}`));
    page.on('response',(response)=>{if(response.status()>=400)failures.push(`http${response.status()}: ${response.url()}`);});
    const response=await page.goto(`http://127.0.0.1:${project.port}/`,{waitUntil:'networkidle'});
    expect(response).not.toBeNull();
    expect(response!.status()).toBeLessThan(400);
    await expect(page.locator('body')).toBeVisible();
    const text=(await page.locator('body').innerText()).trim();
    expect(text.length,`${project.profile}: blank rendered product`).toBeGreaterThan(20);
    const state=await page.evaluate(()=>({
      styleSheets:document.styleSheets.length,
      scrollWidth:Math.max(document.body.scrollWidth,document.documentElement.scrollWidth),
      viewportWidth:window.innerWidth,
      bodyWidth:document.body.getBoundingClientRect().width
    }));
    expect(state.styleSheets,`${project.profile}: no styles active`).toBeGreaterThan(0);
    expect(state.bodyWidth,`${project.profile}: body has no geometry`).toBeGreaterThan(100);
    expect(state.scrollWidth,`${project.profile}: horizontal overflow`).toBeLessThanOrEqual(state.viewportWidth+2);
    expect(failures,`${project.profile}: runtime browser failures`).toEqual([]);
  });
}
