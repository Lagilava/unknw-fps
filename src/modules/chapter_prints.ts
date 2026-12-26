// Archive chapter prints. Objects and light move independently of the page.
const ink = "#102e34", green = "#25665e", sea = "#75afa0", paper = "#f8eac7", gold = "#ffba62", red = "#eb623c", blue = "#386ca7", brown = "#7a4526";
const repeat = (n:number, draw:(i:number)=>string) => Array.from({length:n},(_,i)=>draw(i)).join("");
const p = (fill:string,d:string) => '<path fill="'+fill+'" d="'+d+'"/>';
const r = (fill:string,x:number,y:number,w:number,h:number,rx=0) => '<rect fill="'+fill+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'"/>';
const c = (fill:string,x:number,y:number,radius:number) => '<circle fill="'+fill+'" cx="'+x+'" cy="'+y+'" r="'+radius+'"/>';
const stroke = (color:string,width:number,d:string) => '<path fill="none" stroke="'+color+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+width+'" d="'+d+'"/>';
const group = (transform:string,body:string,motion="") => '<g transform="'+transform+'">'+(motion?'<g class="story-'+motion+'">'+body+'</g>':body)+'</g>';
const at = (x:number,y:number,body:string,angle=0,scale=1) => group('translate('+x+' '+y+') rotate('+angle+') scale('+scale+')',body);
const sky = (color:string) => r(color,0,0,800,300);
const glints = repeat(32,i=>c(paper,i*173%800,i*71%178,i%4===0?2:1));
const town = (color:string) => repeat(27,i=>at(i*31,172-(i*47%105),r(color,0,0,32,200)+r(color,6,-7,15,8)+repeat(5,j=>r(j%3?green:gold,6,9+j*16,12,5))));
const wood = sky(green)+repeat(16,i=>stroke(ink,1,'M0 '+i*24+'l800 -100'));
const desk = p(ink,'M0 235L800 192V300H0Z');
const lines = (n:number,w:number,color=green) => repeat(n,i=>r(color,0,i*17,w-(i*37%70),3,1));
const pen = p(ink,'M-6 0V-155Q0-168 6-155V0L0 25Z')+r(red,-6,-140,12,113)+r(gold,-6,-143,12,6)+p(paper,'M-6 0H6L0 18Z');
const cup = stroke(gold,10,'M31 3Q75-8 64 22Q59 35 32 33')+p(paper,'M-43-9H43L32 49Q0 60-32 49Z')+p(sea,'M-43-9H-22L-14 53L-32 49Z')+stroke(ink,9,'M-36-6Q0-1 36-6')+group('',stroke(paper,3,'M-8-19C-33-44 10-50-6-72M10-24C-5-40 33-54 15-81'),'steam');
const stem = stroke(green,4,'M0 110Q12 45 0 0')+p(green,'M3 67Q-36 62-42 29Q-9 36 3 67M4 46Q6 17 37 12Q39 37 4 46')+repeat(7,i=>at(0,0,p(paper,'M0 0C-44-33-3-56 0 0'),i*51))+c(gold,0,0,9);
const sheet = r(ink,7,10,302,210,3)+r(paper,0,0,302,210,3);
const phone = r(ink,-82,-141,164,282,22)+r(sea,-76,-134,152,268,17)+r(ink,-71,-129,142,258,14)+r(sea,-20,-121,40,4,2)+c(red,0,93,16)+r(paper,-8,91,16,4,2);
const clock = c(ink,0,0,67)+c(paper,0,0,59)+repeat(12,i=>at(0,0,r(ink,-2,-54,4,10),i*30))+stroke(ink,6,'M-26-15L0 0L24-36')+group('',stroke(red,3,'M0 8V-49')+c(red,0,0,6),'clock');
const lunch = r(ink,4,5,161,86,14)+r(gold,0,0,160,80,14)+r(red,0,25,160,51,11)+r(ink,-3,17,166,7)+r(paper,63,14,34,22,3)+stroke(ink,7,'M45 0V-15H115V0');
const chair = stroke(ink,13,'M-68 186L-79 23Q0-13 79 23L68 186M-68 176L-77 280M68 176L77 280')+repeat(7,i=>r(ink,-57+18*i,25,7,127,3))+r(ink,-89,154,178,31,8)+r(red,-87,151,174,18,7)+p(paper,'M-82 52Q0 92 82 52L79 82Q0 110-79 82Z');
const book = p(ink,'M-203-105L0-88L203-105V129L0 144L-203 129Z')+p(paper,'M-192-120Q-72-131 0-99Q72-131 192-120V112Q62 102 0 132Q-60 102-192 112Z')+stroke(gold,4,'M0-96V129');
export const chapterPrints: Record<string,()=>string> = {
  draw:()=>sky(ink)+group('',glints+c(gold,587,68,53),'light')+town(green)+r(ink,0,205,800,95)
    +group('',repeat(35,i=>r(i%3?sea:gold,i*73%760,211+i*41%89,16+i%7*6,2)),'drift')
    +stroke(ink,23,'M115 0L63 300M685 0L737 300M0 244H800')
    +at(389,165,phone+repeat(25,i=>{const h=5+(i*17%41);return r(gold,i*5-61,-h,3,h*2)} )+group('',r(red,-62,-60,3,120),'scan'),-11),
  grid:()=>sky(ink)+p(green,'M110 0L0 300H440L170 0M700 0L340 300H800L755 0')+repeat(11,i=>c(gold,50+i*70,20,10))
    +at(221,77,sheet,-13)+at(270,30,sheet+at(24,27,r(red,0,0,50,10)+at(0,31,lines(7,250)))+stroke(red,4,'M41 94L224 88M50 99L195 93M202 148l12 12 40-45'),7)
    +group('translate(600 245) rotate(34)',pen,'write'),
  relay:()=>wood+at(388,147,book+repeat(11,i=>r(sea,-180,-78+i*17,358,1))+r(red,112,-97,2,197)+at(-164,-77,lines(9,136))+repeat(9,i=>stroke(ink,3,'M135 '+(-73+i*17)+'l6 5 13 -11'))+group('',stroke(red,4,'M125 58q51-17 41 12t-41-12'),'light'),-6)+at(636,224,pen,17)+at(112,170,cup),
  clocks:()=>sky(green)+repeat(10,i=>r(ink,i*89,0,6,208))+desk+at(304,88,clock)+at(496,88,clock,0,.85)+at(229,211,lunch,-5)+at(423,183,lunch,6)+at(665,213,cup,0,.72),
  returned:()=>sky(sea)+c(gold,388,116,159)+p(green,'M0 0Q212 200 0 300M800 0Q588 200 800 300')+stroke(ink,3,'M0 0Q400 97 800 0')+group('',repeat(13,i=>c(paper,40+i*60,10+43*Math.sin(Math.PI*(i+1)/14),6)),'light')+desk+at(402,62,chair)+at(206,196,stem,-24)+at(626,186,stem,26)+at(568,230,stem,-14,.8),
  shadow:()=>sky(green)+p(sea,'M348 73L0 0V300L365 233Z')+desk+stroke(ink,5,'M395 4L464 66L535 5')+r(ink,289,48,364,214,22)+r(gold,302,60,336,186,15)+r(ink,313,70,256,166,18)
    +group('',r(sea,323,79,236,148,19)+p(green,'M323 211L380 130L424 160L559 92V227H323Z'),'light')
    +p(ink,'M410 228L414 152L427 143L422 124Q418 96 444 101Q471 109 461 139L453 145L471 156L486 176L509 166L513 181L476 201L462 192L474 228Z')
    +repeat(16,i=>r(ink,324,87+i*9,232,1))+c(ink,602,103,21)+c(ink,602,154,21)+repeat(6,i=>r(ink,584,190+i*6,35,3))
    +p(ink,'M84 300Q87 243 144 233Q89 183 136 142Q193 104 226 165L223 187L237 207L221 211Q219 240 196 238L199 249Q243 264 250 300Z')+c(ink,120,144,30),
  choir:()=>wood+at(383,152,book+at(-164,-87,lines(11,139))+at(24,-85,lines(8,146))+stroke(red,4,'M-161 9l118-7M30-19l93-2M37-15l50-5')+group('',r(red,29,64,3,19),'light'),5)+at(177,245,pen,-19)+at(640,224,pen,24)+at(654,232,pen,38),
  architect:()=>sky(ink)+p(green,'M0 0H800L510 300H110Z')+at(290,22,r(ink,8,8,245,247)+r(paper,0,0,245,247)+at(26,35,lines(8,196))+stroke(red,3,'M27 171L150 167'),4)
    +group('translate(553 94) rotate(24) scale(1.85)',stem,'sway')+at(247,122,stem,-35,1.6)+at(179,195,stem,-10,1.3),
  depths:()=>sky(sea)+c(gold,534,90,75)+town(green)+repeat(26,i=>r(ink,i*32,100,4,122))+r(ink,0,125,800,5)+road()
    +at(389,213,p(ink,'M-218 4L-213-40L-129-56L-52-117H60L131-57L207-37L219 9H-218Z')+p(blue,'M-215-5L-210-37L-124-52L-49-111H58L129-52L205-34L212 0Z')
      +p(ink,'M-108-55L-44-104H-7V-55ZM1-104H54L108-55H1Z')+p(sea,'M13-99H49L71-80H36Z')+stroke(paper,3,'M-204-23H201')+r(red,-215,-35,22,14)+r(gold,181,-32,23,12)
      +[-133,135].map(x=>c(ink,x,2,39)+c(sea,x,2,24)+c(ink,x,2,15)+c(paper,x,2,6)).join(''))+at(674,240,cup),
  door:()=>sky(gold)+repeat(12,i=>r(red,0,i*26,800,2))+r(ink,258,0,288,300)+r(paper,266,0,268,300)+r(ink,283,6,234,294)+r(brown,292,14,216,286)
    +repeat(4,i=>at(308+i%2*93,31+Math.floor(i/2)*143,r(ink,0,0,79,109)+r(gold,5,6,74,104)+r(brown,5,6,69,97)))
    +r(ink,356,145,88,18)+r(gold,359,146,82,10)+c(ink,482,154,15)+c(gold,485,151,11)
    +group('',p('#102e3455','M0 0H585L0 205ZM800 0V300H453L584 232L646 236L582 202L729 129L592 155Z'),'sway')+at(206,174,stem,-15)+p(ink,'M161 238H246L235 300H172Z'),
  bus:()=>sky(ink)+group('',glints,'light')+town(green)+r(ink,0,205,800,95)+road()
    +at(196,40,r(ink,-6,-6,412,190,14)+r(green,0,0,400,178,10)+r(paper,0,82,400,9)+repeat(6,i=>r(gold,14+i*56,16,46,52,3)+r(gold,14+i*56,102,46,44,3))+r(gold,352,102,36,62,3)+r(ink,340,14,52,40,3)
      +'<text x="366" y="43" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="800" font-size="26" fill="'+gold+'">40</text>'
      +p(ink,'M140 68Q140 47 156 42Q149 21 166 20Q184 21 177 42Q184 45 184 68Z')+p(red,'M141 68Q143 52 158 50H172Q183 53 183 68Z')
      +[78,318].map(x=>c(ink,x,178,31)+c(sea,x,178,17)+c(ink,x,178,8)).join(''))
    +group('',repeat(46,i=>stroke(sea,2,'M'+i*97%800+' '+i*53%210+'l-7 26')),'drift'),
  library:()=>sky(green)+repeat(3,j=>r(ink,0,86+j*94,800,10)+repeat(38,i=>i*7%11===3&&j===1?'':r([red,gold,sea,paper,blue][(i*3+j*2)%5],4+i*21,86+j*94-(48+(i*19+j*31)%30),16,48+(i*19+j*31)%30)))
    +at(452,64,r(ink,7,9,250,164,8)+r(paper,0,0,250,164,8)+r(red,0,0,250,48,8)+r(ink,107,12,36,9,4)
      +'<text x="125" y="122" text-anchor="middle" font-family="Besley,Georgia,serif" font-weight="700" font-size="52" fill="'+ink+'">Juno</text>',7),
  calendar:()=>wood+at(250,22,r(ink,8,10,300,250,4)+r(paper,0,0,300,250,4)+r(red,0,0,300,40,4)
    +repeat(52,i=>{const x=22+i%9*29,y=54+Math.floor(i/9)*31;return r(sea,x,y,24,25,2)+(i<31?stroke(ink,3,'M'+(x+5)+' '+(y+5)+'l14 15m0-15l-14 15'):i===51?c(red,x+12,y+12,8):'')}),-4)+at(655,196,pen,22,.8),
  echo:()=>wood+at(258,145,phone+repeat(9,i=>r(i%2?sea:gold,-53,-81+i*16,85-i%3*13,6,3))+group('',c(gold,0,69,5),'light'),-9)
    +at(416,9,r(ink,5,7,208,266)+r(paper,0,0,208,266)+at(20,22,lines(12,168))+repeat(6,i=>stroke(ink,3,'M15 '+(92+i*17)+'l149 -6l-121 11'))+stroke(red,4,'M19 220L168 216M20 227L142 224'),8)+at(679,249,pen,10),
};
function road(){
  return r(ink,0,197,800,103)+p(sea,'M0 254L800 220V225L0 261ZM0 292L800 254V257L0 296Z');
}
