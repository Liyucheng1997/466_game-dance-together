// 用游戏引擎本身拍摄头像与歌曲封面
import * as THREE from 'three';
import { Stage } from '/src/scene/stage.js';
import { SONGS } from '/src/data/songs.js';
import { DANCERS } from '/src/data/dancers.js';
const s=window.S=new Stage(document.getElementById('gl'),'high');await s.init();s.fade=0;
const W=innerWidth,H=innerHeight;window.log=[];
async function post(name,w,h,crop){s.render(0);const c=document.createElement('canvas');c.width=w;c.height=h;const src=s.renderer.domElement;const k=src.width/W;const [x,y,cw,ch]=crop;c.getContext('2d').drawImage(src,x*k,y*k,cw*k,ch*k,0,0,w,h);const b=await new Promise(r=>c.toBlob(r,'image/webp',.88));await fetch('http://127.0.0.1:5199/'+name+'.webp',{method:'POST',body:b});log.push(name)}
const step=(n,beat,e=.8)=>{for(let i=0;i<n;i++)s.update(1/60,{beat,energy:e,pattern:window.pat??1,section:{type:'chorus',beat:0}})};
window.portraits=async(ids=DANCERS.map(d=>d.id),looks=[0,1,2])=>{s.setVenue('arena');s.mode='debug';s.marker.visible=false;s.venue.group.visible=false;
 for(const id of ids)for(const k of looks){const D=DANCERS.find(d=>d.id===id);s.scene.background=new THREE.Color(D.color).lerp(new THREE.Color(k==1?'#ffffff':k==2?'#10122e':D.color),k?.45:0);s.setColors(D.color,'#ffffff','#ffe14d');await s.setCast([{id,look:k}]);const m=s.main;m.dancer.group.position.set(0,0,0);m.state.setLoop('gJS_sBM_d03_mJS3_ch04',.01);m.dancer.setMood(id==='hiya'||id==='kai'?'cool':'smile',99);m.dancer.blinkT=99;
 const hd=()=>{const v=new THREE.Vector3();m.dancer.raw.head.getWorldPosition(v);return v};s.debug=[new THREE.Vector3(.25,1.4,2.2),new THREE.Vector3(0,1.3,0),24];step(50,0,.3);const h=hd();s.debug=[new THREE.Vector3(h.x+.30,h.y+.05,h.z+2.1),new THREE.Vector3(h.x,h.y-.005,h.z),13];step(12,0,.3);const q=Math.min(W,H);await post(id+'_'+k,256,256,[(W-q)/2,(H-q)/2,q,q])}
 s.venue.group.visible=true};
// 封面：主角 + 动作 + 场馆机位
const CV={starlight:['seri',0,'gWA_sFM_d25_mWA0_ch01',10,[.45,.85,2.5],[0,1.2,0],37,1],neon:['luna',0,'gWA_sFM_d25_mWA0_ch01',54,[-.6,.75,2.6],[.05,1.22,0],37,0],soda:['yuzu',0,'gLO_sFM_d15_mLO2_ch17',38,[.5,.85,2.6],[0,1.14,0],37,0],moon:['luna',1,'gJS_sFM_d01_mJS3_ch04',14,[-.2,.8,2.7],[0,1.32,0],40,0],alarm:['hiya',0,'gLH_sFM_d18_mLH4_ch19',34,[.5,.55,2.4],[0,1.12,0],40,0],pixel:['yuzu',2,'gPO_sFM_d12_mPO1_ch16',22,[-.4,.95,2.3],[0,1.16,0],37,6],sunset:['kai',2,'gLH_sFM_d18_mLH4_ch19',42,[-.5,.8,2.8],[0,1.28,0],38,0],firework:['seri',2,'gLO_sFM_d15_mLO2_ch17',38,[0,.62,3.3],[0,1.28,0],40,3]};window.CV=CV;
window.cover=async(id,save=1)=>{const S0=SONGS.find(x=>x.id===id);const [d,k,clip,beat,p,l,f,pt]=CV[id];window.pat=pt;s.venue&&(s.venue.group.visible=true);s.vname=null;s.setVenue(S0.venue);s.setColors(...S0.colors);s.mode='debug';s.marker.visible=false;s.bursts.a.fill(-1000);
 const cast=id==='firework'||id==='starlight'?[{id:d,look:k},...DANCERS.filter(x=>x.id!==d).map(x=>({id:x.id,look:0}))]:[{id:d,look:k}];await s.setCast(cast);s.form='v';s.dancers.forEach((x,i)=>{x.dancer.group.position.set([0,-1.35,1.35,-2.5,2.5][i],0,[0,-1.1,-1.1,-2,-2][i]);x.dancer.group.visible=true;x.state.setPose(clip,beat,.01);x.dancer.blinkT=99;x.dancer.setMood(S0.mood==='cool'?'cool':'smile',99);x.dancer.setMouth(S0.mood==='cool'?null:{aa:.6});x.dancer.lookAmt=1.6});
 s.debug=[new THREE.Vector3(...p),new THREE.Vector3(...l),f];step(70,4.02,1);const c=s.chest(0);s.debug=[new THREE.Vector3(c.x+p[0],p[1],c.z+p[2]),new THREE.Vector3(c.x+l[0],l[1],c.z),f];step(20,4.02,1);if(id==='firework'||id==='starlight'){s.effect('finish');step(55,4.02,1);s.flash=0;s.lines=0;step(1,4.02,1)}
 const q=Math.min(W,H);if(save)await post('cover_'+id,640,640,[(W-q)/2,(H-q)/2,q,q]);else s.render(0)};
const L=()=>{if(!window.hold)s.render(0);requestAnimationFrame(L)};L();window.ready=1;
