// Original title artwork in a 1600 by 900 coordinate space.
export function poster(canvas:HTMLCanvasElement,paint:string,model:number,rain:boolean){
const c=canvas.getContext('2d')!
canvas.width=2400;canvas.height=1350;c.scale(1.5,1.5)
let seed=81
const random=()=> (seed=seed*16807%2147483647)/2147483647
type Ink=string|CanvasGradient
function grad(a:number,b:number,...inks:string[]){let g=c.createLinearGradient(0,a,0,b);inks.forEach((v,i)=>g.addColorStop(i/(inks.length-1),v));return g}
function rect(x:number,y:number,w:number,h:number,color:Ink){c.fillStyle=color;c.fillRect(x,y,w,h)}
function glow(x:number,y:number,r:number,color:string){
let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');rect(x-r,y-r,r*2,r*2,g)}
function line(x:number,y:number,u:number,v:number,color:Ink,w=1){c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()}
function shape(d:string,color:Ink,edge?:string,w=1){const p=new Path2D(d);c.fillStyle=color;c.fill(p);if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(p)}}
function ellipse(x:number,y:number,w:number,h:number,color:Ink){c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fill()}
rect(0,0,1600,900,grad(0,580,'#070921','#231452','#652085','#fa4085','#ff9772'))
glow(1100,340,530,'#ff50757a')
for(let i=0;i<750;i++)rect(random()*1600,random()*390,random()*2,1.3,'#fff7')
for(let i=0;i<130;i++){
let x=random()*1600,y=100+random()*340
line(x,y,x+random()*290,y-6,random()<.5?'#fa759b22':'#42115b33',random()*5)
}
glow(1100,315,280,'#ff845daa')
c.save();c.beginPath();c.arc(1100,315,169,0,7);c.clip()
const sun=grad(140,470,'#fff6a3','#ffb050','#ff6176','#ff2a94')
rect(900,140,400,128,sun)
for(let i=0;i<13;i++)rect(900,268+i*18,400,17-i*1.15,sun)
c.restore()
const neon=['#fe318f','#68edff','#a776ff','#ff9857']
for(let layer=0;layer<3;layer++){
 for(let x=-10;x<1600;){
 const w=(15+random()*48)*(1+layer*.55),edge=Math.min(1,Math.abs(x-1050)/510)
 let y=490-(70+edge*245)*random()-layer*edge*64+layer*42
 if(x>1220&&x<1280)y=110
 if(x>1420&&x<1510)y=65
 const col=['#72347c','#351c62','#110f32'][layer],light=neon[Math.floor(random()*4)]
 rect(x,y,w,580-y,col)
 rect(x+w*.69,y,w*.31,580-y,'#08062555')
 rect(x,y,w,2,light+'90')
 if(random()<.65){rect(x+w*.2,y-14,w*.45,14,col);rect(x+w*.33,y-64,2,54,col);rect(x+w*.33,y-64,3,3,'#ff6682')}
 for(let j=y+8;j<560;j+=7+layer*3)for(let k=x+4;k<x+w-5;k+=6+layer*2){
 if(random()<.38)rect(k,j,2+random()*4,2+layer,random()<.45?light+'95':'#dfbdff55')
 }
 if(layer>0){
 for(let j=0;j<3;j++)rect(x+3+j*5,y+3,2,random()*230,light+'a0')
 if(w>66){rect(x+w-10,y+10,5,565-y,light);glow(x+w,y+87,80,light+'44')}
 }
 x+=w+random()*14
 }
}
function sign(x:number,y:number,label:string,col:string,size:number){
glow(x,y+65,125,col+'61')
rect(x-6,y-8,size+12,label.length*size+17,'#140931')
c.strokeStyle=col;c.lineWidth=2;c.strokeRect(x-5,y-5,size+10,label.length*size+10)
c.fillStyle=col;c.font='900 '+size*.85+'px Arial';c.textAlign='center';c.shadowBlur=12;c.shadowColor=col
Array.from(label).forEach((v,i)=>c.fillText(v,x+size/2,y+size*(i+.83)))
c.shadowBlur=0
}
sign(1375,182,'NOVA','#ff3b96',30);sign(1535,264,'電気街','#5ffbff',39);sign(759,285,'夜走','#fc459f',33)
for(let i=0;i<4;i++){c.beginPath();c.moveTo(1150,0-i*39);c.quadraticCurveTo(1350,270-i*29,1600,135-i*31);c.strokeStyle='#0b0929';c.lineWidth=i+1;c.stroke()}
rect(0,551,1600,349,grad(550,900,'#431e56','#211646','#080a1e'))
for(let i=0;i<3600;i++){
 const x=random()*1600,y=560+random()*350,col=neon[Math.floor(x/85)%4]
 rect(x,y,random()*90,random()*2,col+(random()<.2?'36':'12'))
}
for(let i=0;i<3;i++)line(0,520+i*16,1600,434+i*45,'#090921',10+i*6)
for(let i=0;i<21;i++)line(i*83,516-i*4,i*83,561,'#0a0920',8)
for(let i=0;i<5;i++)line(0,531+i*6,1600,478+i*11,i%2?'#ff3592':'#ff9ab6',2)
line(0,588,1600,871,'#c57ddd66',12)
line(0,592,1600,885,'#ff518444',3)
for(let i=0;i<330;i++){
 const x=random()*1600,y=random()*900
 if(rain)line(x,y,x-5,y+13,'#b3caff35',.8)
}
let shade=c.createLinearGradient(0,0,1050,0);shade.addColorStop(0,'#05071cf9');shade.addColorStop(.57,'#080822cc');shade.addColorStop(1,'#10092a00');rect(0,0,1100,900,shade)
rect(0,708,1600,192,grad(708,900,'#04071900','#050719e8','#050719'))
// Coupe, rear three-quarter view
c.save();c.translate(-10,2)
ellipse(1110,704,451,49,'#060518cf')
glow(872,701,190,'#ff006157')
for(let i=0;i<180;i++){const x=680+random()*390;rect(x,698+random()*96,random()*48,random()*2,'#ff34742f')}
const ink='#070719',rim='#b996ff',cyan='#72edff'
const body=grad(472,710,'#ffd2ff',paint,'#301567',paint,'#151132','#09081d')
function wheel(x:number,y:number,w:number,h:number){
 ellipse(x-10,y,w+11,h+2,'#050512');ellipse(x,y,w,h,'#16132b');ellipse(x,y,w*.87,h*.9,grad(y-h,y+h,rim,'#171536','#655294'));ellipse(x,y,w*.81,h*.84,ink)
 for(let i=0;i<14;i++){
 const a=i*Math.PI/7;line(x,y,x+w*.79*Math.sin(a),y+h*.8*Math.cos(a),'#474364',5)
 line(x+1,y,x+w*.8*Math.sin(a+.04),y+h*.8*Math.cos(a+.04),'#9492ad',1)}
 ellipse(x,y,w*.28,h*.28,ink);ellipse(x,y,4,7,rim)
}
wheel(765,644,39,68);wheel(1159,655,49,78);wheel(1435,618,35,63)
shape('M665 589 L674 549 Q677 535 710 526 L873 489 Q962 436 1028 424 Q1114 409 1210 425 Q1251 432 1340 492 Q1442 504 1486 542 L1502 594 L1494 641 L1475 650 Q1479 540 1430 549 Q1396 555 1386 662 L1216 702 Q1217 564 1154 570 Q1099 576 1091 711 L1022 728 L687 675 L654 634 Z',body,'#d69aff',2)
shape('M679 546 L1071 573 L1098 626 L1081 707 L1016 723 L673 668 L653 629 Z',grad(547,720,paint,'#2d144d','#100e28',paint,'#0a091b'))
const roof=model===1?933:1008
shape('M839 503 L'+roof+' 430 Q1100 407 1212 428 L1338 497 L1149 522 L1026 524 Z',grad(416,530,'#ffe3da',paint,'#361259'),rim,2)
shape('M870 499 L'+(roof+10)+' 440 L1110 445 L1023 510 Z',grad(437,510,'#532c6b','#191733','#0b0a1f'),'#f09cce',2)
for(let i=0;i<6;i++)line(905+i*16,490-i*8,1030+i*10,499-i*8,'#bb66af66')
shape('M1142 444 Q1194 434 1220 446 L1325 499 L1090 522 Z',grad(440,520,'#fa808a','#523365','#130e2c','#07091c'),rim,2)
shape('M1161 443 L1174 443 L1162 516 L1146 517 Z',ink)
shape('M1090 526 L1341 502 L1481 541 L1340 519 L1130 552 L1050 578 L677 543 L717 526 L1033 543 Z',grad(501,573,'#ffb8bf',paint,'#ffacff'))
line(1080,574,1423,523,cyan,2)
shape('M1190 564 L1379 533 L1353 629 L1221 678 L1328 616 L1350 545 Z','#100d30aa')
shape('M1214 683 L1388 640 L1381 669 L1206 711 Z',ink)
line(1213,691,1384,650,cyan,3)
line(1207,560,1336,540,'#edcdff',2);line(1200,568,1231,563,ink,5)
shape('M1307 509 L1323 482 Q1378 465 1363 501 L1334 508 Z',ink,cyan,2)
shape('M665 556 L1039 583 L1084 569 L1074 628 L1039 643 L665 603 Z',ink)
shape('M659 635 L1021 683 L1088 663 L1084 710 L1015 734 L665 676 Z',ink,'#4b3269',2)
line(671,615,1030,656,rim,2);line(677,671,1014,722,paint,3)
for(let i=0;i<9;i++)line(793+i*18,663+i*2.5,785+i*18,691+i*2.5,'#36304e',6)
for(const x of [710,744,961,1000]){const y=665+(x-710)*.139;ellipse(x,y,17,13,'#967fb8');ellipse(x,y,14,11,ink)}
c.save();c.translate(841,631);c.rotate(.106);rect(-46,-15,92,30,'#c5c5ea');c.fillStyle=ink;c.font='900 21px Arial';c.fillText('MP 20',0,8);c.restore()
if(model!==1){
for(const x of [759,979])shape('M'+x+' 538 l5 -46 h17 l4 47 Z',ink)
shape('M646 482 L749 476 L1088 492 L1082 512 L656 498 Z',ink,'#ea91ff',2)
shape('M1045 487 L1116 475 L1110 513 L1050 523 Z','#24153c',rim,2)}
c.shadowBlur=23;c.shadowColor='#ff0055'
for(let i=0;i<3;i++){
 for(let x of [681,918]){
 const y=567+i*10+(x-681)*.084
 line(x,y,x+112,y+9,'#ff074d',9);line(x,y,x+112,y+9,'#fff0ed',3)
 }
 line(1031,596+i*10,1072,583+i*10,'#ff295d',6)
}
line(791,586,922,597,'#ff1143',4);c.shadowBlur=0
glow(741,580,103,'#ff003c65');glow(988,608,110,'#ff003b70')
line(1470,543,1492,552,cyan,6);glow(1490,552,68,'#58e6ff99')
c.restore()
}