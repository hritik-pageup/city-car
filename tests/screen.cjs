const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch({channel:process.env.CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
 try{
 const p=await b.newPage({viewport:{width:1280,height:720}})
 p.on('pageerror',e=>console.log(e.message));p.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,280))})
 await p.goto('http://localhost:3000');await p.waitForTimeout(1300);await p.screenshot({path:'title.png'})
 if(process.argv[2]){
 await p.getByRole('button',{name:'Drive',exact:true}).click()
 await p.waitForTimeout(4500);await p.screenshot({path:'drive.png'})
 console.log(await p.locator('body').innerText())
 }
 }finally{await b.close()}
})()