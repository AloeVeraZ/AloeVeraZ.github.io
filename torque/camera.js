(()=>{var Dr=Object.create;var ft=Object.defineProperty;var Rr=Object.getOwnPropertyDescriptor;var jr=Object.getOwnPropertyNames;var qr=Object.getPrototypeOf,Fr=Object.prototype.hasOwnProperty;var Bt=(t=>typeof require<"u"?require:typeof Proxy<"u"?new Proxy(t,{get:(e,r)=>(typeof require<"u"?require:e)[r]}):t)(function(t){if(typeof require<"u")return require.apply(this,arguments);throw Error('Dynamic require of "'+t+'" is not supported')});var At=(t,e)=>()=>(t&&(e=t(t=0)),e);var et=(t,e)=>()=>(e||t((e={exports:{}}).exports,e),e.exports),Lr=(t,e)=>{for(var r in e)ft(t,r,{get:e[r],enumerable:!0})},Gt=(t,e,r,o)=>{if(e&&typeof e=="object"||typeof e=="function")for(let h of jr(e))!Fr.call(t,h)&&h!==r&&ft(t,h,{get:()=>e[h],enumerable:!(o=Rr(e,h))||o.enumerable});return t};var Ht=(t,e,r)=>(r=t!=null?Dr(qr(t)):{},Gt(e||!t||!t.__esModule?ft(r,"default",{value:t,enumerable:!0}):r,t)),Br=t=>Gt(ft({},"__esModule",{value:!0}),t);var ae,Te=At(()=>{ae=class t extends Uint8Array{static alloc(e){return new t(e)}static isBuffer(e){return e instanceof t}static from(e,r="utf8"){return typeof e!="string"?new t(e):r==="latin1"?new t(Array.from(e,o=>o.charCodeAt(0))):new t(new TextEncoder().encode(e))}static concat(e){let r=new t(e.reduce((h,g)=>h+g.length,0)),o=0;for(let h of e)r.set(h,o),o+=h.length;return r}get view(){return new DataView(this.buffer,this.byteOffset,this.byteLength)}writeUInt16LE(e,r=0){this.view.setUint16(r,e,!0)}writeUInt32LE(e,r=0){this.view.setUint32(r,e,!0)}writeUInt32BE(e,r=0){this.view.setUint32(r,e)}toString(e="utf8"){return new TextDecoder(e).decode(this)}indexOf(e,r=0){if(typeof e=="number")return super.indexOf(e,r);let o=super.indexOf(e[0],r);for(;o!==-1;){if(e.every((h,g)=>this[o+g]===h))return o;o=super.indexOf(e[0],o+1)}return-1}}});function Ut(t,e){return ir(t,e||{},0,0)}function lr(t,e){e||(e={});var r=sr();r.p(t);var o=ir(t,e,e.dictionary?6:2,4);return Kr(o,e),$e(o,o.length-4,r.d()),o}function ut(t,e){if(e){for(var r=new ke(t.length),o=0;o<t.length;++o)r[o]=t.charCodeAt(o);return r}if(Jt)return Jt.encode(t);for(var h=t.length,g=new ke(t.length+(t.length>>1)),N=0,T=function(G){g[N++]=G},o=0;o<h;++o){if(N+5>g.length){var Z=new ke(N+8+(h-o<<1));Z.set(g),g=Z}var W=t.charCodeAt(o);W<128||e?T(W):W<2048?(T(192|W>>6),T(128|W&63)):W>55295&&W<57344?(W=65536+(W&1047552)|t.charCodeAt(++o)&1023,T(240|W>>18),T(128|W>>12&63),T(128|W>>6&63),T(128|W&63)):(T(224|W>>12),T(128|W>>6&63),T(128|W&63))}return rr(g,0,N)}function fr(t,e){e||(e={});var r={},o=[];cr(t,"",r,e);var h=0,g=0;for(var N in r){var T=r[N],Z=T[0],W=T[1],G=W.level==0?0:8,ee=ut(N),re=ee.length,ce=W.comment,ve=ce&&ut(ce),me=ve&&ve.length,Ce=zt(W.extra);re>65535&&pt(11);var je=G?Ut(Z,W):Z,Pe=je.length,qe=Xr();qe.p(Z),o.push(ar(W,{size:Z.length,crc:qe.d(),c:je,f:ee,m:ve,u:re!=N.length||ve&&ce.length!=me,o:h,compression:G})),h+=30+re+Ce+Pe,g+=76+2*(re+Ce)+(me||0)+Pe}for(var xe=new ke(g+22),Me=h,ze=g-h,we=0;we<o.length;++we){var ee=o[we];Xt(xe,ee.o,ee,ee.f,ee.u,ee.c.length);var le=30+ee.f.length+zt(ee.extra);xe.set(ee.c,ee.o+le),Xt(xe,h,ee,ee.f,ee.u,ee.c.length,ee.o,ee.m),h+=16+le+(ee.m?ee.m.length:0)}return tn(xe,h,o.length,ze,Me),xe}var ke,He,Nt,_t,Ot,Wt,Kt,Qt,Gr,It,er,bn,Vt,$t,Ye,de,at,tt,de,de,de,de,ht,de,Hr,Wr,tr,rr,Vr,pt,Je,st,St,Ct,Zt,it,nr,Yt,Zr,or,Yr,Jr,Xr,sr,ir,ar,$e,Kr,cr,Jt,Qr,en,zt,Xt,tn,kt=At(()=>{Te();ke=Uint8Array,He=Uint16Array,Nt=Int32Array,_t=new ke([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),Ot=new ke([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),Wt=new ke([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),Kt=function(t,e){for(var r=new He(31),o=0;o<31;++o)r[o]=e+=1<<t[o-1];for(var h=new Nt(r[30]),o=1;o<30;++o)for(var g=r[o];g<r[o+1];++g)h[g]=g-r[o]<<5|o;return{b:r,r:h}},Qt=Kt(_t,2),Gr=Qt.b,It=Qt.r;Gr[28]=258,It[258]=28;er=Kt(Ot,0),bn=er.b,Vt=er.r,$t=new He(32768);for(de=0;de<32768;++de)Ye=(de&43690)>>1|(de&21845)<<1,Ye=(Ye&52428)>>2|(Ye&13107)<<2,Ye=(Ye&61680)>>4|(Ye&3855)<<4,$t[de]=((Ye&65280)>>8|(Ye&255)<<8)>>1;at=(function(t,e,r){for(var o=t.length,h=0,g=new He(e);h<o;++h)t[h]&&++g[t[h]-1];var N=new He(e);for(h=1;h<e;++h)N[h]=N[h-1]+g[h-1]<<1;var T;if(r){T=new He(1<<e);var Z=15-e;for(h=0;h<o;++h)if(t[h])for(var W=h<<4|t[h],G=e-t[h],ee=N[t[h]-1]++<<G,re=ee|(1<<G)-1;ee<=re;++ee)T[$t[ee]>>Z]=W}else for(T=new He(o),h=0;h<o;++h)t[h]&&(T[h]=$t[N[t[h]-1]++]>>15-t[h]);return T}),tt=new ke(288);for(de=0;de<144;++de)tt[de]=8;for(de=144;de<256;++de)tt[de]=9;for(de=256;de<280;++de)tt[de]=7;for(de=280;de<288;++de)tt[de]=8;ht=new ke(32);for(de=0;de<32;++de)ht[de]=5;Hr=at(tt,9,0),Wr=at(ht,5,0),tr=function(t){return(t+7)/8|0},rr=function(t,e,r){return(e==null||e<0)&&(e=0),(r==null||r>t.length)&&(r=t.length),new ke(t.subarray(e,r))},Vr=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],pt=function(t,e,r){var o=new Error(e||Vr[t]);if(o.code=t,Error.captureStackTrace&&Error.captureStackTrace(o,pt),!r)throw o;return o},Je=function(t,e,r){r<<=e&7;var o=e/8|0;t[o]|=r,t[o+1]|=r>>8},st=function(t,e,r){r<<=e&7;var o=e/8|0;t[o]|=r,t[o+1]|=r>>8,t[o+2]|=r>>16},St=function(t,e){for(var r=[],o=0;o<t.length;++o)t[o]&&r.push({s:o,f:t[o]});var h=r.length,g=r.slice();if(!h)return{t:or,l:0};if(h==1){var N=new ke(r[0].s+1);return N[r[0].s]=1,{t:N,l:1}}r.sort(function(Me,ze){return Me.f-ze.f}),r.push({s:-1,f:25001});var T=r[0],Z=r[1],W=0,G=1,ee=2;for(r[0]={s:-1,f:T.f+Z.f,l:T,r:Z};G!=h-1;)T=r[r[W].f<r[ee].f?W++:ee++],Z=r[W!=G&&r[W].f<r[ee].f?W++:ee++],r[G++]={s:-1,f:T.f+Z.f,l:T,r:Z};for(var re=g[0].s,o=1;o<h;++o)g[o].s>re&&(re=g[o].s);var ce=new He(re+1),ve=Ct(r[G-1],ce,0);if(ve>e){var o=0,me=0,Ce=ve-e,je=1<<Ce;for(g.sort(function(ze,we){return ce[we.s]-ce[ze.s]||ze.f-we.f});o<h;++o){var Pe=g[o].s;if(ce[Pe]>e)me+=je-(1<<ve-ce[Pe]),ce[Pe]=e;else break}for(me>>=Ce;me>0;){var qe=g[o].s;ce[qe]<e?me-=1<<e-ce[qe]++-1:++o}for(;o>=0&&me;--o){var xe=g[o].s;ce[xe]==e&&(--ce[xe],++me)}ve=e}return{t:new ke(ce),l:ve}},Ct=function(t,e,r){return t.s==-1?Math.max(Ct(t.l,e,r+1),Ct(t.r,e,r+1)):e[t.s]=r},Zt=function(t){for(var e=t.length;e&&!t[--e];);for(var r=new He(++e),o=0,h=t[0],g=1,N=function(Z){r[o++]=Z},T=1;T<=e;++T)if(t[T]==h&&T!=e)++g;else{if(!h&&g>2){for(;g>138;g-=138)N(32754);g>2&&(N(g>10?g-11<<5|28690:g-3<<5|12305),g=0)}else if(g>3){for(N(h),--g;g>6;g-=6)N(8304);g>2&&(N(g-3<<5|8208),g=0)}for(;g--;)N(h);g=1,h=t[T]}return{c:r.subarray(0,o),n:e}},it=function(t,e){for(var r=0,o=0;o<e.length;++o)r+=t[o]*e[o];return r},nr=function(t,e,r){var o=r.length,h=tr(e+2);t[h]=o&255,t[h+1]=o>>8,t[h+2]=t[h]^255,t[h+3]=t[h+1]^255;for(var g=0;g<o;++g)t[h+g+4]=r[g];return(h+4+o)*8},Yt=function(t,e,r,o,h,g,N,T,Z,W,G){Je(e,G++,r),++h[256];for(var ee=St(h,15),re=ee.t,ce=ee.l,ve=St(g,15),me=ve.t,Ce=ve.l,je=Zt(re),Pe=je.c,qe=je.n,xe=Zt(me),Me=xe.c,ze=xe.n,we=new He(19),le=0;le<Pe.length;++le)++we[Pe[le]&31];for(var le=0;le<Me.length;++le)++we[Me[le]&31];for(var ne=St(we,7),Ne=ne.t,Be=ne.l,Ie=19;Ie>4&&!Ne[Wt[Ie-1]];--Ie);var Ge=W+5<<3,De=it(h,tt)+it(g,ht)+N,_e=it(h,re)+it(g,me)+N+14+3*Ie+it(we,Ne)+2*we[16]+3*we[17]+7*we[18];if(Z>=0&&Ge<=De&&Ge<=_e)return nr(e,G,t.subarray(Z,Z+W));var Re,Ee,b,S;if(Je(e,G,1+(_e<De)),G+=2,_e<De){Re=at(re,ce,0),Ee=re,b=at(me,Ce,0),S=me;var I=at(Ne,Be,0);Je(e,G,qe-257),Je(e,G+5,ze-1),Je(e,G+10,Ie-4),G+=14;for(var le=0;le<Ie;++le)Je(e,G+3*le,Ne[Wt[le]]);G+=3*Ie;for(var M=[Pe,Me],w=0;w<2;++w)for(var z=M[w],le=0;le<z.length;++le){var P=z[le]&31;Je(e,G,I[P]),G+=Ne[P],P>15&&(Je(e,G,z[le]>>5&127),G+=z[le]>>12)}}else Re=Hr,Ee=tt,b=Wr,S=ht;for(var le=0;le<T;++le){var U=o[le];if(U>255){var P=U>>18&31;st(e,G,Re[P+257]),G+=Ee[P+257],P>7&&(Je(e,G,U>>23&31),G+=_t[P]);var $=U&31;st(e,G,b[$]),G+=S[$],$>3&&(st(e,G,U>>5&8191),G+=Ot[$])}else st(e,G,Re[U]),G+=Ee[U]}return st(e,G,Re[256]),G+Ee[256]},Zr=new Nt([65540,131080,131088,131104,262176,1048704,1048832,2114560,2117632]),or=new ke(0),Yr=function(t,e,r,o,h,g){var N=g.z||t.length,T=new ke(o+N+5*(1+Math.ceil(N/7e3))+h),Z=T.subarray(o,T.length-h),W=g.l,G=(g.r||0)&7;if(e){G&&(Z[0]=g.r>>3);for(var ee=Zr[e-1],re=ee>>13,ce=ee&8191,ve=(1<<r)-1,me=g.p||new He(32768),Ce=g.h||new He(ve+1),je=Math.ceil(r/3),Pe=2*je,qe=function(Y){return(t[Y]^t[Y+1]<<je^t[Y+2]<<Pe)&ve},xe=new Nt(25e3),Me=new He(288),ze=new He(32),we=0,le=0,ne=g.i||0,Ne=0,Be=g.w||0,Ie=0;ne+2<N;++ne){var Ge=qe(ne),De=ne&32767,_e=Ce[Ge];if(me[De]=_e,Ce[Ge]=De,Be<=ne){var Re=N-ne;if((we>7e3||Ne>24576)&&(Re>423||!W)){G=Yt(t,Z,0,xe,Me,ze,le,Ne,Ie,ne-Ie,G),Ne=we=le=0,Ie=ne;for(var Ee=0;Ee<286;++Ee)Me[Ee]=0;for(var Ee=0;Ee<30;++Ee)ze[Ee]=0}var b=2,S=0,I=ce,M=De-_e&32767;if(Re>2&&Ge==qe(ne-M))for(var w=Math.min(re,Re)-1,z=Math.min(32767,ne),P=Math.min(258,Re);M<=z&&--I&&De!=_e;){if(t[ne+b]==t[ne+b-M]){for(var U=0;U<P&&t[ne+U]==t[ne+U-M];++U);if(U>b){if(b=U,S=M,U>w)break;for(var $=Math.min(M,U-2),A=0,Ee=0;Ee<$;++Ee){var k=ne-M+Ee&32767,O=me[k],D=k-O&32767;D>A&&(A=D,_e=k)}}}De=_e,_e=me[De],M+=De-_e&32767}if(S){xe[Ne++]=268435456|It[b]<<18|Vt[S];var _=It[b]&31,R=Vt[S]&31;le+=_t[_]+Ot[R],++Me[257+_],++ze[R],Be=ne+b,++we}else xe[Ne++]=t[ne],++Me[t[ne]]}}for(ne=Math.max(ne,Be);ne<N;++ne)xe[Ne++]=t[ne],++Me[t[ne]];G=Yt(t,Z,W,xe,Me,ze,le,Ne,Ie,ne-Ie,G),W||(g.r=G&7|Z[G/8|0]<<3,G-=7,g.h=Ce,g.p=me,g.i=ne,g.w=Be)}else{for(var ne=g.w||0;ne<N+W;ne+=65535){var j=ne+65535;j>=N&&(Z[G/8|0]=W,j=N),G=nr(Z,G+1,t.subarray(ne,j))}g.i=N}return rr(T,0,o+tr(G)+h)},Jr=(function(){for(var t=new Int32Array(256),e=0;e<256;++e){for(var r=e,o=9;--o;)r=(r&1&&-306674912)^r>>>1;t[e]=r}return t})(),Xr=function(){var t=-1;return{p:function(e){for(var r=t,o=0;o<e.length;++o)r=Jr[r&255^e[o]]^r>>>8;t=r},d:function(){return~t}}},sr=function(){var t=1,e=0;return{p:function(r){for(var o=t,h=e,g=r.length|0,N=0;N!=g;){for(var T=Math.min(N+2655,g);N<T;++N)h+=o+=r[N];o=(o&65535)+15*(o>>16),h=(h&65535)+15*(h>>16)}t=o,e=h},d:function(){return t%=65521,e%=65521,(t&255)<<24|(t&65280)<<8|(e&255)<<8|e>>8}}},ir=function(t,e,r,o,h){if(!h&&(h={l:1},e.dictionary)){var g=e.dictionary.subarray(-32768),N=new ke(g.length+t.length);N.set(g),N.set(t,g.length),t=N,h.w=g.length}return Yr(t,e.level==null?6:e.level,e.mem==null?h.l?Math.ceil(Math.max(8,Math.min(13,Math.log(t.length)))*1.5):20:12+e.mem,r,o,h)},ar=function(t,e){var r={};for(var o in t)r[o]=t[o];for(var o in e)r[o]=e[o];return r},$e=function(t,e,r){for(;r;++e)t[e]=r,r>>>=8},Kr=function(t,e){var r=e.level,o=r==0?0:r<6?1:r==9?3:2;if(t[0]=120,t[1]=o<<6|(e.dictionary&&32),t[1]|=31-(t[0]<<8|t[1])%31,e.dictionary){var h=sr();h.p(e.dictionary),$e(t,2,h.d())}};cr=function(t,e,r,o){for(var h in t){var g=t[h],N=e+h,T=o;Array.isArray(g)&&(T=ar(o,g[1]),g=g[0]),g instanceof ke?r[N]=[g,T]:(r[N+="/"]=[new ke(0),T],cr(g,N,r,o))}},Jt=typeof TextEncoder<"u"&&new TextEncoder,Qr=typeof TextDecoder<"u"&&new TextDecoder,en=0;try{Qr.decode(or,{stream:!0}),en=1}catch{}zt=function(t){var e=0;if(t)for(var r in t){var o=t[r].length;o>65535&&pt(9),e+=o+4}return e},Xt=function(t,e,r,o,h,g,N,T){var Z=o.length,W=r.extra,G=T&&T.length,ee=zt(W);$e(t,e,N!=null?33639248:67324752),e+=4,N!=null&&(t[e++]=20,t[e++]=r.os),t[e]=20,e+=2,t[e++]=r.flag<<1|(g<0&&8),t[e++]=h&&8,t[e++]=r.compression&255,t[e++]=r.compression>>8;var re=new Date(r.mtime==null?Date.now():r.mtime),ce=re.getFullYear()-1980;if((ce<0||ce>119)&&pt(10),$e(t,e,ce<<25|re.getMonth()+1<<21|re.getDate()<<16|re.getHours()<<11|re.getMinutes()<<5|re.getSeconds()>>1),e+=4,g!=-1&&($e(t,e,r.crc),$e(t,e+4,g<0?-g-2:g),$e(t,e+8,r.size)),$e(t,e+12,Z),$e(t,e+14,ee),e+=16,N!=null&&($e(t,e,G),$e(t,e+6,r.attrs),$e(t,e+10,N),e+=14),t.set(o,e),e+=Z,ee)for(var ve in W){var me=W[ve],Ce=me.length;$e(t,e,+ve),$e(t,e+2,Ce),t.set(me,e+4),e+=4+Ce}return G&&(t.set(T,e),e+=G),e},tn=function(t,e,r,o,h){$e(t,e,101010256),$e(t,e+8,r),$e(t,e+10,r),$e(t,e+12,o),$e(t,e+16,h)}});var ur=et((An,hr)=>{Te();hr.exports=Object.freeze({})});var dr=et((In,pr)=>{Te();pr.exports=Object.freeze({})});var gr=et((Cn,mr)=>{Te();mr.exports=Object.freeze({})});var Pt=et((vr,dt)=>{Te();(function(t,e){let r=e();typeof dt=="object"&&dt.exports?dt.exports=r:t.DeckFieldTags36h11=r})(typeof globalThis=="object"?globalThis:vr,()=>{"use strict";return Object.freeze([57948543051,59498712231,59133511713,60527243497,64308969905,65542086003,1570935333,4570528323,9189644189,9115345212,13936729254,17036128504,18952582164,18753773744,19969498994,21877611414,25427209038,28093235948,29808535122,32336336285,36431974697,36184565189,37418301711,41967662609,43890307829,47057427331,48748314607,50214825861,56297192566,56066640338,60884361568,12872940643,19096692507,21549952597,26672269255,28204941670,28173392202,29781966262,37813287046,42389124888,47235095178,50168524841,56410991961,60007549953,61056786991,67567695709,6619752488,9381200314,10847026520,17508217390,31626685649,36443268931,37684870057,42480907991,51780419690,54887495804,5053033729,14930897441,28307315116,32088435188,38416105092,38070155808,39901392460,44112771509,45610080381,50773931019,51162985858,56863847090,5575530439,21231135030,21057498394,27603172064,44386990387,63332003018,7202383524,12980417905,22873707345,24102971253,32239302305,63811865067,24468079122,30837756293,63721254444,24643296243,32447832262,53160753417,64317770509,15445942810,45267536196,20223111246,22162879714,35821980502,45394085963,62576890779,8493489960,9522359174,28120150687,42881759296,14648754492,21128778862,22347129860,26808406878,39291051122,41264298134,45850347272,52120079088,38418441243,58350848108,5363955799,21441905571,57270859945,60537821069,68393216685,30581419413,59221806668,54285091417,31152221119,46957140192,48597015694,22065179164,6753014155,31878993531,39573173067,2321459421,27815238696,43098642885,8764931620,34002813497,40369308462,19072577092,37161669371,2816746779,42621873344,58153639752,58896479046,19896285853,26723860559,20451215763,519212181,51285424429,29300709315,26373355508,14416068183,50210285781,44812027725,24277456713,8822373435,12528220367,38833065864,45611520848,16336001826,35326562100,6068863310,7070919432,43030664610,51398061867,2510677596,39435882132,27899759890,26844445868,47560850335,880756179,48142380886,52955891428,34842303334,17667767639,3226644840,33668616216,45985128158,24419332377,56175669634,11724851467,1070287884,12645994456,39561250551,20555997877,2106919517,61550613500,5727375261,6608426378,26327706066,30664301787,8694736634,67117953439,32570229211,26955750826,30548436940,2588080084,30466229827,5884167015,35319081906,35202827586,11705808062,47814308621,48814302409,33750477105,7329756713,5172815632,62667814418,8042697370,41324720813,61487215028,25216825064,19651251434,61012489405,49310774664,4065661325,56045314846,1783679311,65106779910,5130786008,26355161721,46293025539,53941182935,29155164661,19834385930,21807816549,57917769605,42798274394,42791755808,8080674355,51620754457,39843810519,7477156098,23159486512,68632810857,36128745432,37123005970,46513294907,35962969588,58036193427,11331951996,57621708018,36550984540,25317702076,67570251236,51985628863,917551864,60358747370,48930973851,33435088065,24567521851,12819380629,62567181680,48066992489,7436993683,1675801686,65129687964,38216812266,2171795702,3670905406,61703392814,51426651054,19363877073,10442836981,49672759844,65416833651,34522093723,39942480468,22335339227,23933250351,51376489642,23200526924,30635452050,27084843017,57753053910,33170960092,12333450472,14291168423,67883816910,66489107310,23598042984,37708783835,42013698859,26748650738,39351178204,29956403656,44412565139,9070561392,7550828499,26174516281,6951486212,13582431750,1138083597,41633706338,38164823743,30794292052,41726988092,39558003006,27266680858,28550459181,43376980742,61814797527,34651496282,45156801725,40843379831,1355108331,3627006808,11891320729,40754322134,9355019245,68100172447,3410653821,21389042545,22375939723,19454595210,55427828066,21107133824,21676574857,38008768349,53885922401,35415189691,53757428122,7154960285,34646697125,60032707070,21847136319,12233800511,8911918821,46795412770,50473881226,23554198432,29177152362,64662424437,16834440047,58006742010,9542887078,62676913623,68200271198,48206727709,54227449597,45736737176,30869176002,5815916400,23525462658,56358404828,27200885640,67915383751,62472733381,30818593503,66137142266,40201844898,33727244922,56248078636,56126351077,10671864860,49756322753,53948414469,63654906301,3380441771,38572005294,10144490913,47883978523,7498408022,34471219577,64108138821,17048464619,54851967695,12474712555,4342079871,14976472021,6086308334,11527409358,57123806665,4871923687,23534752023,39612946240,32998336383,40388672626,10602303889,63274116281,32971355975,4955156865,39865122125,48916615414,15655931765,19865883436,42984961321,54867887981,17320049925,62013366409,17070411206,58479675163,63669295976,32705397665,67986400097,38363490932,17753684418,46788605533,30873880908,12197247678,16588648628,4036394249,1863112670,2550639776,15612627667,11559940610,16970842766,32396043670,50905073427,41486436825,28470074830,44940881890,2264297380,57224347533,37035339379,54873174882,48565795897,23168483578,62510049030,32648674145,31774040261,43594174341,44707318820,59224035835,35965797818,14933850950,5787927760,1453160883,33044976981,45279749224,33379499517,3315228518,47531285155,64823521655,27759834731,11647006061,5327193516,65041821376,3171636945,17984184941,48341488231,40526747823,52998792758,20013187913,36025999729,62886631532,50749133433,61838980961,14705535266,35967316879,27242599737,5640551940,2421279009,45944242392,66890223777,38309443383,4485484387,29155110243,66152460462,54315826578,40099221069,11245192677,61285828700,17550165356,62887168703,56680065469,33063910639,34557506904,30444066624,52478710281,13421173433,53574996205,44932983135,42396506177,22985324850,45042497072,17346219760,39361024438,20140580585,46733781476,24274661173,7046675801,13399165571,11748003642,24849265611,1121584581,8428966251,17559677135,67579312699,39755648124,34827598339,14196414255,10842855598,53599778949,18776976234,56320854651,17923122701,55672586391,39914253076,16202981237,37284835311,46883951851,2929509747,19712930587,63335061090,47140321847,51764317547,33118754202,62080095810,57709025536,11037941216,4378901146,24914546743,45217042354,42270345783,37359170684,13094125893,12698626238,50159191258,652269001,30026670894,14081911601,23182777167,11808608176,2466589291,56842503353,12262720447,43613905596,64891777580,20266797391,22640205146,30911886353,7334413358,19781181704,9872755656,14836707397,43999269318,3871154753,60369858108,2123250858,40469492594,13871341530,47611190868,18865298113,28058458520,23611652440,24192074229,3045152941,62027486203,22367034149,17527574176,31399212358,15205839811,15262080023,45635512149,59175560949,3471392117,48048350571,45172577168,36259690636,43511498849,37524495739,18611333144,62875214208,45453075936,41713015157,24692348604,1185552027,22449485679,20778668660,54938891254,17200827275,16415252389,23494537719,33632749995,40277245884,36797542612,12825076243,46207951742,5665623763,19050116827,5237509279,22460471354,15095593694,17129048440,63233826295,2599448909,58546002871,41341635064,7619849115,6999761995,10845886663,14362694235,33507624272,8964240288,62469386208])})});var wr=et((yr,nt)=>{Te();(function(t,e){let r=e();typeof nt=="object"&&nt.exports?nt.exports=r:t.DeckFieldTags=r})(typeof globalThis=="object"?globalThis:yr,()=>{"use strict";let t=[1,2,3,4,5,2,3,4,3,6,6,6,6,6,5,5,5,4,6,5,4,3,2,5,4,3,4,1,1,1,1,1,2,2,2,3],e=[1,1,1,1,1,2,2,2,3,1,2,3,4,5,2,3,4,3,6,6,6,6,6,5,5,5,4,6,5,4,3,2,5,4,3,4],r=globalThis.DeckFieldTags36h11||(typeof nt=="object"&&nt.exports&&typeof Bt=="function"?Pt():null);if(!r||r.length!==587)throw new Error("Field camera tags: load field-camera-36h11.js before field-camera-tags.js");let o=[[1,9],[9,9],[9,1],[1,1]];function h(b,S=r){let I=S[b];if(I===void 0)throw new Error(`Field camera tags: no 36h11 code for tag ${b}`);let M=new Uint8Array(100).fill(1);for(let w=0;w<8;w++)for(let z=0;z<8;z++)M[(w+1)*10+z+1]=0;for(let w=0;w<36;w++)M[(e[w]+1)*10+t[w]+1]=Math.floor(I/2**(35-w))%2;return M}let g=b=>{let S=new Uint8Array(100);for(let I=0;I<10;I++)for(let M=0;M<10;M++)S[I*10+M]=b[(9-M)*10+I];return S},N=b=>{let S=0,I=0;for(let M=0;M<36;M++){let w=b[(e[M]+1)*10+t[M]+1]&1;M<18?S=S*2+w:I=I*2+w}return[S,I]},T=new WeakMap;function Z(b){let S=T.get(b);if(S)return S;let I=Object.keys(b).map(Number),M=I.length;return S={id:Int32Array.from(I),hi:new Int32Array(M*4),lo:new Int32Array(M*4)},I.forEach((w,z)=>{let P=h(w,b);for(let U=0;U<4;U++){let[$,A]=N(P);S.hi[z*4+U]=$,S.lo[z*4+U]=A,P=g(P)}}),T.set(b,S),S}let W=b=>(b-=b>>>1&1431655765,b=(b&858993459)+(b>>>2&858993459),(b+(b>>>4)&252645135)*16843009>>>24);function G(b,S){let I=[];for(let w=0;w<4;w++){let[z,P]=b[w],[U,$]=S[w];I.push([z,P,1,0,0,0,-U*z,-U*P,U]),I.push([0,0,0,z,P,1,-$*z,-$*P,$])}for(let w=0;w<8;w++){let z=w;for(let P=w+1;P<8;P++)Math.abs(I[P][w])>Math.abs(I[z][w])&&(z=P);if(Math.abs(I[z][w])<1e-12)return null;[I[w],I[z]]=[I[z],I[w]];for(let P=0;P<8;P++){if(P===w)continue;let U=I[P][w]/I[w][w];if(U)for(let $=w;$<9;$++)I[P][$]-=U*I[w][$]}}let M=new Float64Array(9);for(let w=0;w<8;w++)M[w]=I[w][8]/I[w][w];return M[8]=1,M}let ee=(b,S,I)=>{let M=b[6]*S+b[7]*I+b[8];return[(b[0]*S+b[1]*I+b[2])/M,(b[3]*S+b[4]*I+b[5])/M]};function re(b){let[S,I,M,w]=b,z=[M[0]-S[0],M[1]-S[1]],P=[w[0]-I[0],w[1]-I[1]],U=z[0]*P[1]-z[1]*P[0];if(Math.abs(U)<1e-12)return[(S[0]+I[0]+M[0]+w[0])/4,(S[1]+I[1]+M[1]+w[1])/4];let $=((I[0]-S[0])*P[1]-(I[1]-S[1])*P[0])/U;return[S[0]+$*z[0],S[1]+$*z[1]]}let ce=b=>{let S=0;for(let I=0;I<4;I++){let M=b[I],w=b[I+1&3];S+=M[0]*w[1]-w[0]*M[1]}return S/2};function ve(b,S,I,M,w){if(!(M>=0&&w>=0&&M<=S-1&&w<=I-1))return NaN;let z=M|0,P=w|0;z>=S-1&&(z=S-2),P>=I-1&&(P=I-2);let U=M-z,$=w-P,A=P*S+z;return(b[A]*(1-U)+b[A+1]*U)*(1-$)+(b[A+S]*(1-U)+b[A+S+1]*U)*$}let me=(b,S)=>b*S>6e6?2:1;function Ce(b,S,I,M={}){let w=S|0,z=I|0;if(!b||b.length<w*z)throw new Error("Field camera tags: the image is smaller than width \xD7 height");let P=M.codes||r,U=Z(P),$=M.maxHamming??2,A=M.ids==null?null:new Set(Array.from(M.ids,Number)),k=M.decimate==="auto"?me(w,z):Math.max(1,Math.floor(M.decimate||1)),O=M.minContrast??20,D=b,_=w,R=z;if(k>1){_=Math.floor(w/k),R=Math.floor(z/k),D=new Uint8Array(_*R);let n=k*k;for(let p=0;p<R;p++)for(let d=0;d<_;d++){let s=0;for(let E=0;E<k;E++){let F=(p*k+E)*w+d*k;for(let q=0;q<k;q++)s+=b[F+q]}D[p*_+d]=s/n+.5|0}}let j=4,Y=Math.ceil(_/j),L=Math.ceil(R/j),oe=new Uint8Array(Y*L),K=new Uint8Array(Y*L);for(let n=0;n<L;n++)for(let p=0;p<Y;p++){let d=255,s=0,E=Math.min(R,n*j+j),F=Math.min(_,p*j+j);for(let q=n*j;q<E;q++){let H=q*_;for(let X=p*j;X<F;X++){let V=D[H+X];V<d&&(d=V),V>s&&(s=V)}}oe[n*Y+p]=d,K[n*Y+p]=s}let fe=new Uint8Array(Y*L),pe=new Uint8Array(Y*L);for(let n=0;n<L;n++)for(let p=0;p<Y;p++){let d=255,s=0;for(let E=Math.max(0,n-1);E<=Math.min(L-1,n+1);E++)for(let F=Math.max(0,p-1);F<=Math.min(Y-1,p+1);F++){let q=E*Y+F;oe[q]<d&&(d=oe[q]),K[q]>s&&(s=K[q])}fe[n*Y+p]=d,pe[n*Y+p]=s}let he=new Uint8Array(_*R);for(let n=0;n<R;n++){let p=n/j|0,d=n*_;for(let s=0;s<_;s++){let E=p*Y+(s/j|0),F=fe[E],q=pe[E];q-F>=O&&D[d+s]*2<F+q&&(he[d+s]=1)}}let te=4096,J=new Int32Array(te),Q=new Int32Array(te),i=new Int32Array(te),a=new Int32Array(te),u=0,x=()=>{te*=2;let n=p=>{let d=new Int32Array(te);return d.set(p),d};J=n(J),Q=n(Q),i=n(i),a=n(a)},v=n=>{for(;a[n]!==n;)a[n]=a[a[n]],n=a[n];return n},m=0,l=0;for(let n=0;n<R;n++){let p=n*_,d=u,s=0,E=m;for(;s<_;){if(!he[p+s]){s++;continue}let F=s;for(;s<_&&he[p+s];)s++;for(u===te&&x(),J[u]=F,Q[u]=s,i[u]=n,a[u]=u;E<l&&Q[E]<F;)E++;for(let q=E;q<l&&J[q]<=s;q++){let H=v(q),X=v(u);H!==X&&(H<X?a[X]=H:a[H]=X)}u++}m=d,l=u}let y=new Map;for(let n=0;n<u;n++){let p=v(n),d=y.get(p);d||(d={n:0,x0:1e9,x1:-1,y0:i[n],y1:i[n],runs:[]},y.set(p,d)),d.n+=Q[n]-J[n],J[n]<d.x0&&(d.x0=J[n]),Q[n]>d.x1&&(d.x1=Q[n]),d.y1=i[n],d.runs.push(n)}let C=Math.max(4,(M.minSize??10)/k),f=[];for(let n of y.values()){let p=n.x1-n.x0,d=n.y1-n.y0+1;if(p<C||d<C||n.x0<=0||n.y0<=0||n.x1>=_||n.y1>=R-1||n.n<C*C*.15)continue;let s=je(n,J,Q,i,C);if(!s)continue;let E=s.map(([q,H])=>[(q+.5)*k-.5,(H+.5)*k-.5]),F=ze(b,w,z,E,U,$,k,M);F&&(!A||A.has(F.id))&&f.push(F)}f.sort((n,p)=>n.hamming-p.hamming||p.margin-n.margin);let c=[];for(let n of f){let p=Math.sqrt(Math.abs(ce(n.corners)));c.some(d=>d.id===n.id&&Math.hypot(d.center[0]-n.center[0],d.center[1]-n.center[1])<p*.5)||c.push(n)}return c}function je(b,S,I,M,w){let z=[],P=-1,U=0,$=0,A=()=>{P>=0&&z.push([U-.5,P],[$-.5,P])};for(let l of b.runs)M[l]!==P?(A(),P=M[l],U=S[l],$=I[l]):(S[l]<U&&(U=S[l]),I[l]>$&&($=I[l]));A();let k=z.length;if(k<8)return null;let O=0,D=0;for(let l of z)O+=l[0],D+=l[1];O/=k,D/=k;let _=(l,y)=>{let C=-1,f=0;for(let c=0;c<k;c++){let n=z[c][0]-l,p=z[c][1]-y,d=n*n+p*p;d>C&&(C=d,f=c)}return f},R=z[_(O,D)],j=z[_(R[0],R[1])],Y=j[0]-R[0],L=j[1]-R[1],oe=Math.hypot(Y,L);if(oe<w)return null;let K=0,fe=0,pe=null,he=null;for(let l of z){let y=(Y*(l[1]-R[1])-L*(l[0]-R[0]))/oe;y>K&&(K=y,pe=l),y<fe&&(fe=y,he=l)}if(!pe||!he||K<oe*.1||-fe<oe*.1)return null;let te=[R,pe,j,he];ce(te)<0&&(te=[R,he,j,pe]);let J=[0,1,2,3].map(l=>Math.hypot(te[l+1&3][0]-te[l][0],te[l+1&3][1]-te[l][1])),Q=Math.min(...J),i=Math.max(...J);if(Q<w*.7||i>Q*5)return null;for(let l=0;l<4;l++){let y=te[l+3&3],C=te[l],f=te[l+1&3],c=y[0]-C[0],n=y[1]-C[1],p=f[0]-C[0],d=f[1]-C[1],s=(c*p+n*d)/Math.hypot(c,n)/Math.hypot(p,d);if(Math.abs(s)>.9||c*d-n*p>0)return null}let a=Math.max(2,.08*(Q+i)/2),u=0;for(let l of z){let y=1e9;for(let C=0;C<4;C++){let f=te[C],c=te[C+1&3],n=c[0]-f[0],p=c[1]-f[1],d=n*n+p*p,s=((l[0]-f[0])*n+(l[1]-f[1])*p)/d;s=s<0?0:s>1?1:s;let E=f[0]+s*n-l[0],F=f[1]+s*p-l[1],q=E*E+F*F;q<y&&(y=q)}y>a*a&&u++}if(u>Math.max(3,k*.08))return null;let x=b.n/ce(te);if(x<.03||x>1.3)return null;let v=(te[0][0]+te[1][0]+te[2][0]+te[3][0])/4,m=(te[0][1]+te[1][1]+te[2][1]+te[3][1])/4;return te.map(([l,y])=>{let C=Math.hypot(l-v,y-m)||1;return[l+(l-v)/C*.5,y+(y-m)/C*.5]})}function Pe(b,S,I,M,w){let z=[],P=Math.abs(ce(M)),U=A=>Math.hypot(M[A+1&3][0]-M[A][0],M[A+1&3][1]-M[A][1]);for(let A=0;A<4;A++){let k=M[A],O=M[A+1&3],D=O[0]-k[0],_=O[1]-k[1],R=Math.hypot(D,_),j=P/((R+U(A+2&3))/2)/8,Y=w(j),L=D/R,oe=_/R,K=oe,fe=-L,pe=Math.max(6,Math.min(80,Math.round(R/1.5))),he=[],te=.25,J=Math.ceil(Y/te),Q=new Float64Array(2*J+1);for(let i=0;i<pe;i++){let a=.08+.84*(i+.5)/pe,u=k[0]+D*a,x=k[1]+_*a,v=!0;for(let s=-J;s<=J;s++){let E=ve(b,S,I,u+K*s*te,x+fe*s*te);if(E!==E){v=!1;break}Q[s+J]=E}if(!v)continue;let m=0,l=-1;for(let s=1;s<2*J;s++){let E=Q[s+1]-Q[s-1];E>m&&(m=E,l=s)}if(l>0){let s=l;for(;s<2*J-1&&Q[s+2]-Q[s]>=m*.97;)s++;l=l+s>>1}if(l<2||l>2*J-2)continue;let y=255,C=0;for(let s=0;s<=l;s++)Q[s]<y&&(y=Q[s]);for(let s=l;s<=2*J;s++)Q[s]>C&&(C=Q[s]);if(C-y<15)continue;let f=(y+C)/2,c=l;for(;c>0&&Q[c]>f;)c--;for(;c<2*J-1&&Q[c+1]<=f;)c++;let n=Q[c],p=Q[c+1];if(!(n<=f&&p>=f)||p===n)continue;let d=(c-J+(f-n)/(p-n))*te;he.push([a*R,d])}if(he.length<4)return null;z.push(qe(k,L,oe,K,fe,he,R))}let $=[];for(let A=0;A<4;A++){let k=xe(z[A+3&3],z[A],M[A]);if(!k)return null;$.push(k)}return $}function qe(b,S,I,M,w,z,P){let U=(O,D)=>{let _=Array.from({length:D},()=>new Float64Array(D+1));for(let[j,Y]of O){let L=j/P,oe=D===3?[1,L,L*L]:[1,L];for(let K=0;K<D;K++){for(let fe=0;fe<D;fe++)_[K][fe]+=oe[K]*oe[fe];_[K][D]+=oe[K]*Y}}for(let j=0;j<D;j++){let Y=j;for(let L=j+1;L<D;L++)Math.abs(_[L][j])>Math.abs(_[Y][j])&&(Y=L);if([_[j],_[Y]]=[_[Y],_[j]],Math.abs(_[j][j])<1e-12)return null;for(let L=0;L<D;L++){if(L===j)continue;let oe=_[L][j]/_[j][j];for(let K=j;K<=D;K++)_[L][K]-=oe*_[j][K]}}let R=_.map((j,Y)=>j[D]/j[Y]);return{a:R[0],b:R[1]/P,c:D===3?R[2]/(P*P):0}},$=(O,D)=>O.reduce((_,[R,j])=>_+(j-(D.a+D.b*R+D.c*R*R))**2,0),A=O=>{let D=U(O,2);if(!D||O.length<10||P<16)return D;let _=U(O,3);if(!_)return D;let R=$(O,D),j=$(O,_),Y=Math.max(j/(O.length-3),1e-4);return(R-j)/Y>12?_:D},k=A(z);if(k){let O=z.map(([j,Y])=>Math.abs(Y-(k.a+k.b*j+k.c*j*j))),D=[...O].sort((j,Y)=>j-Y),_=Math.max(.35,3*D[D.length>>1]),R=z.filter((j,Y)=>O[Y]<=_);if(R.length>=4&&R.length<z.length){let j=A(R);j&&(k=j)}}return k||(k={a:0,b:0,c:0}),{ox:b[0],oy:b[1],ux:S,uy:I,nx:M,ny:w,...k}}function xe(b,S,I){let M=I[0],w=I[1];for(let z=0;z<8;z++){let P=[],U=[];for(let O of[b,S]){let D=M-O.ox,_=w-O.oy,R=D*O.ux+_*O.uy,j=D*O.nx+_*O.ny,Y=O.b+2*O.c*R;P.push(j-(O.a+O.b*R+O.c*R*R)),U.push([O.nx-Y*O.ux,O.ny-Y*O.uy])}let $=U[0][0]*U[1][1]-U[0][1]*U[1][0];if(Math.abs($)<1e-9)return null;let A=(P[0]*U[1][1]-P[1]*U[0][1])/$,k=(U[0][0]*P[1]-U[1][0]*P[0])/$;if(M-=A,w-=k,A*A+k*k<1e-10)break}return Number.isFinite(M)&&Number.isFinite(w)?[M,w]:null}let Me=[[1,1],[9,1],[9,9],[1,9]];function ze(b,S,I,M,w,z,P,U={}){let $=M,A=Math.sqrt(Math.abs(ce($)));for(let c of[n=>Math.max(1.5,Math.min(n*.7,1.5*P+1.5)),n=>Math.max(1.5,Math.min(n*.35,2))]){let n=Pe(b,S,I,$,c);if(!n||n.some((p,d)=>Math.hypot(p[0]-$[d][0],p[1]-$[d][1])>A*.2))return null;$=n}if(ce($)<=0)return null;let k=G(Me,$);if(!k)return null;let O=(c,n)=>c===0||c===9||n===0||n===9,D=(c,n)=>!O(c,n)&&(c===1||c===8||n===1||n===8),_=new Float64Array(100),R=Math.sqrt(Math.abs(ce($)))/8,j=U.spread??(R<4?.15:.25);for(let c=0;c<10;c++)for(let n=0;n<10;n++){let p=0;for(let d=-1;d<=1;d++)for(let s=-1;s<=1;s++){let[E,F]=ee(k,n+.5+j*s,c+.5+j*d);p+=ve(b,S,I,E,F)}if(p!==p&&!O(c,n))return null;_[c*10+n]=p/9}let Y=U.sharpen??Math.max(0,Math.min(1,(5-R)/3)),L=Y?new Float64Array(100):_;if(Y)for(let c=0;c<10;c++)for(let n=0;n<10;n++){let p=_[c*10+n];if(p!==p){L[c*10+n]=p;continue}let d=0;for(let[s,E]of[[-1,0],[1,0],[0,-1],[0,1]]){let F=c+s,q=n+E,H=F>=0&&F<10&&q>=0&&q<10?_[F*10+q]:p;d+=p-(H===H?H:p)}L[c*10+n]=p+Y*d}let oe=c=>{let n=[[0,0,0,0],[0,0,0,0],[0,0,0,0]],p=0,d=0;for(let E=0;E<10;E++)for(let F=0;F<10;F++){let q=L[E*10+F];if(!c(E,F)||q!==q)continue;let H=[1,F-4.5,E-4.5];p++,d+=q;for(let X=0;X<3;X++){for(let V=0;V<3;V++)n[X][V]+=H[X]*H[V];n[X][3]+=H[X]*q}}for(let E=0;E<3;E++)for(let F=0;F<3;F++){if(F===E)continue;let q=n[F][E]/n[E][E];for(let H=E;H<4;H++)n[F][H]-=q*n[E][H]}let s={a:n[0][3]/n[0][0],b:n[1][3]/n[1][1],c:n[2][3]/n[2][2],mean:d/p,n:p};return Number.isFinite(s.a+s.b+s.c)?s:{a:s.mean,b:0,c:0,mean:s.mean,n:p}},K=oe(D),fe=oe(O);if(fe.n<18||fe.mean-K.mean<25)return null;let pe=(c,n)=>(K.a+fe.a+(K.b+fe.b)*(n-4.5)+(K.c+fe.c)*(c-4.5))/2,he=0,te=0;for(let c=0;c<10;c++)for(let n=0;n<10;n++)D(c,n)&&L[c*10+n]>pe(c,n)?he++:O(c,n)&&L[c*10+n]<pe(c,n)&&te++;if(he>2||te>6)return null;let J=0,Q=0,i=0,a=0,u=0,x=0;for(let c=0;c<36;c++){let n=e[c]+1,p=t[c]+1,d=L[n*10+p]-pe(n,p),s=d>0?1:0;s?(i+=d,a++):(u-=d,x++),c<18?J=J*2+s:Q=Q*2+s}let v=99,m=-1;for(let c=0;c<w.hi.length;c++){let n=W(w.hi[c]^J)+W(w.lo[c]^Q);n<v&&(v=n,m=c)}if(v>z)return null;let l=w.id[m>>2],y=m&3,C=o.map(([c,n])=>{for(let d=0;d<y;d++)[c,n]=[10-n,c];let p=Me.findIndex(([d,s])=>d===c&&s===n);return $[p]}),f=Math.min(a?i/a:255,x?u/x:255);return{id:l,hamming:v,margin:Math.round(f*10)/10,corners:C.map(c=>[c[0],c[1]]),center:re(C)}}let we=b=>{let S=b>>>0||1;return()=>{S=S+1831565813|0;let I=Math.imul(S^S>>>15,1|S);return I=I+Math.imul(I^I>>>7,61|I)^I,((I^I>>>14)>>>0)/4294967296}},le={black:28,white:222,sky:38,surround:58,seam:78,tile:128},ne=.35;function Ne(b,S,I){if(b.flat!==null)return b.flat;let M=b.tag;if(M!==null){let P=S<0?0:S>=10?9:S|0,U=I<0?0:I>=10?9:I|0;return M[U*10+P]?le.white:le.black}if(S<0||I<0||S>=144||I>=144)return le.surround;let w=S-24*Math.round(S/24),z=I-24*Math.round(I/24);return w<ne&&w>-ne||z<ne&&z>-ne?le.seam:b.tone[(I/24|0)*6+(S/24|0)]}function Be(b,S,I,M,w,z,P,U){let $=M[0][0],A=M[0][1],k=M[1][0],O=M[1][1],D=M[2][0],_=M[2][1],R=(k-$)*(_-A)-(D-$)*(O-A);if(Math.abs(R)<1e-9)return;let j=R>0?1:-1,Y=1/R,L=w[1][0]-w[0][0],oe=w[2][0]-w[0][0],K=w[1][1]-w[0][1],fe=w[2][1]-w[0][1],pe=(L*(_-A)-oe*(O-A))*Y,he=(oe*(k-$)-L*(D-$))*Y,te=(K*(_-A)-fe*(O-A))*Y,J=(fe*(k-$)-K*(D-$))*Y,Q=Math.max(0,Math.ceil(Math.min($,k,D)-1e-9)),i=Math.min(S-1,Math.floor(Math.max($,k,D)+1e-9)),a=Math.max(0,Math.ceil(Math.min(A,O,_)-1e-9)),u=Math.min(I-1,Math.floor(Math.max(A,O,_)+1e-9));if(Q>i||a>u)return;let x=-1e-7*Math.abs(R),v=P*P,m=[-j*(O-A),-j*(_-O),-j*(A-_)],l=[j*(k-$),j*(D-k),j*($-D)],y=[j*((O-A)*$-(k-$)*A),j*((_-O)*k-(D-k)*O),j*((A-_)*D-($-D)*_)],C=w[0][0],f=w[0][1];for(let c=a;c<=u;c++){let n=Q,p=i;for(let s=0;s<3;s++){let E=m[s],F=x-l[s]*c-y[s];if(E>1e-12){let q=Math.ceil(F/E-1e-9);q>n&&(n=q)}else if(E<-1e-12){let q=Math.floor(F/E+1e-9);q<p&&(p=q)}else F>0&&(n=1,p=0)}let d=c*S;for(let s=n;s<=p;s++){let E=C+pe*(s-$)+he*(c-A),F=f+te*(s-$)+J*(c-A),q=0;for(let H=0;H<P;H++){let X=U[H];for(let V=0;V<P;V++){let B=U[V];q+=Ne(z,E+pe*B+he*X,F+te*B+J*X)}}b[d+s]=q/v}}}function Ie(b,S,I,M,w,z,P,U,$,A,k,O,D){let _=new Array((A+1)*(k+1)),R=new Float64Array(A+1),j=new Float64Array(k+1),Y=new Float64Array(D);for(let L=0;L<D;L++)Y[L]=(L+.5)/D-.5;for(let L=0;L<=A;L++)R[L]=z+(P-z)*L/A;for(let L=0;L<=k;L++)j[L]=U+($-U)*L/k;for(let L=0;L<=k;L++)for(let oe=0;oe<=A;oe++){let K=M(...w(R[oe],j[L]));_[L*(A+1)+oe]=K&&Number.isFinite(K[0])&&Number.isFinite(K[1])?K:null}for(let L=0;L<k;L++)for(let oe=0;oe<A;oe++){let K=_[L*(A+1)+oe],fe=_[L*(A+1)+oe+1],pe=_[(L+1)*(A+1)+oe+1],he=_[(L+1)*(A+1)+oe];if(!K||!fe||!pe||!he)continue;let te=Math.min(K[0],fe[0],pe[0],he[0]),J=Math.max(K[0],fe[0],pe[0],he[0]),Q=Math.min(K[1],fe[1],pe[1],he[1]),i=Math.max(K[1],fe[1],pe[1],he[1]);if(J<-1||te>S||i<-1||Q>I)continue;let a=[R[oe],j[L]],u=[R[oe+1],j[L]],x=[R[oe+1],j[L+1]],v=[R[oe],j[L+1]];Be(b,S,I,[K,fe,pe],[a,u,x],O,D,Y),Be(b,S,I,[K,pe,he],[a,x,v],O,D,Y)}}function Ge(b,S,I,M,w){let z=(w&&w.points||[]).map(J=>[+J[0],+J[1],+(J[2]||0)]),P=Math.max(0,Math.min(255,+w.shade));if(z.length<3||!z.every(J=>J.every(Number.isFinite))||!Number.isFinite(P))throw new Error("Field camera tags: a shape needs three or more [x,y,z] points and a shade from 0 to 255");let U=0,$=0,A=0;for(let J=0;J<z.length;J++){let Q=z[J],i=z[(J+1)%z.length];U+=(Q[1]-i[1])*(Q[2]+i[2]),$+=(Q[2]-i[2])*(Q[0]+i[0]),A+=(Q[0]-i[0])*(Q[1]+i[1])}let k=Math.hypot(U,$,A);if(k<1e-9)return;U/=k,$/=k,A/=k;let O=0,D=0,_=0,R=0;for(let J of z){let Q=J[0]-z[0][0],i=J[1]-z[0][1],a=J[2]-z[0][2],u=Math.hypot(Q,i,a);u>R&&(R=u,O=Q/u,D=i/u,_=a/u)}let j=$*_-A*D,Y=A*O-U*_,L=U*D-$*O,oe=z.map(J=>{let Q=J[0]-z[0][0],i=J[1]-z[0][1],a=J[2]-z[0][2];return[Q*O+i*D+a*_,Q*j+i*Y+a*L]}),K=De(oe),fe={flat:P,tag:null,tone:null},pe=new Float64Array([0]),he=(J,Q,i,a,u,x)=>{let v=a/x,m=u/x,l=[0,1,2].map(C=>J[C]+v*(Q[C]-J[C])+m*(i[C]-J[C])),y=M(l[0],l[1],l[2]);return y&&Number.isFinite(y[0])&&Number.isFinite(y[1])?y:null},te=[[0,0],[0,0],[0,0]];for(let[J,Q,i]of K){let a=z[J],u=z[Q],x=z[i],v=Math.max(Math.hypot(u[0]-a[0],u[1]-a[1],u[2]-a[2]),Math.hypot(x[0]-a[0],x[1]-a[1],x[2]-a[2]),Math.hypot(x[0]-u[0],x[1]-u[1],x[2]-u[2])),m=Math.max(1,Math.min(48,Math.ceil(v/3))),l=[];for(let y=0;y<=m;y++){let C=[];for(let f=0;f<=m-y;f++)C.push(he(a,u,x,f,y,m));l.push(C)}for(let y=0;y<m;y++)for(let C=0;C<m-y;C++){let f=l[y][C],c=l[y][C+1],n=l[y+1][C];if(f&&c&&n&&Be(b,S,I,[f,c,n],te,fe,1,pe),C+y+1<m){let p=l[y+1][C+1];c&&p&&n&&Be(b,S,I,[c,p,n],te,fe,1,pe)}}}}function De(b){let S=b.length,I=0;for(let U=0;U<S;U++){let $=b[U],A=b[(U+1)%S];I+=$[0]*A[1]-A[0]*$[1]}let M=[...Array(S).keys()];I<0&&M.reverse();let w=(U,$,A)=>($[0]-U[0])*(A[1]-U[1])-($[1]-U[1])*(A[0]-U[0]),z=[],P=0;for(;M.length>3&&P++<S*S;){let U=!1;for(let $=0;$<M.length;$++){let A=M[($+M.length-1)%M.length],k=M[$],O=M[($+1)%M.length],D=b[A],_=b[k],R=b[O];if(w(D,_,R)<=1e-12)continue;let j=!1;for(let Y of M){if(Y===A||Y===k||Y===O)continue;let L=b[Y];if(w(D,_,L)>=0&&w(_,R,L)>=0&&w(R,D,L)>=0){j=!0;break}}if(!j){z.push([A,k,O]),M.splice($,1),U=!0;break}}if(!U)break}for(let U=1;U+1<M.length;U++)z.push([M[0],M[U],M[U+1]]);return z}function _e(b={}){let S=b.width|0,I=b.height|0,M=b.project,w=b.seed??1;if(!(S>0&&I>0))throw new Error("Field camera tags: synth needs a width and a height");if(typeof M!="function")throw new Error("Field camera tags: synth needs project(x,y,z) \u2192 [u,v]");let z=b.background instanceof Uint8ClampedArray;if(z&&b.background.length!==S*I)throw new Error("The background size must match the camera frame.");let P=z?new Float32Array(b.background):new Float32Array(S*I).fill(le.sky);if(b.background==="field"){let $=we(w^2654435769),A=new Float32Array(36);for(let k=0;k<36;k++)A[k]=le.tile+($()-.5)*14;Ie(P,S,I,M,(k,O)=>[k,O,0],-48,192,-48,192,40,40,{flat:null,tag:null,tone:A},2)}else typeof b.background=="number"&&P.fill(b.background);for(let $ of b.shapes||[])Ge(P,S,I,M,$);for(let $ of b.tags||[]){let A=h($.id,b.codes||r),[k,O,D,_]=$.corners;if(!k||!O||!D||!_)throw new Error("Field camera tags: each tag needs four corners");Ie(P,S,I,M,(j,Y)=>{let L=(j-1)/8,oe=(Y-1)/8;return[0,1,2].map(K=>_[K]+L*(D[K]-_[K])+oe*(k[K]-_[K]))},0,10,0,10,20,20,{flat:null,tag:A,tone:null},4)}if(b.blur>0&&Re(P,S,I,b.blur),b.gradient){let $=b.gradient;for(let A=0;A<I;A++){let k=A*S;for(let O=0;O<S;O++)P[k+O]*=1+$*((O/(S-1)-.5)*.8+(A/(I-1)-.5)*.4)}}let U=new Uint8ClampedArray(S*I);if(b.noise>0){let $=we(w),A=8192,k=new Float32Array(A);for(let D=0;D<A;D+=2){let _=Math.sqrt(-2*Math.log($()+1e-12)),R=2*Math.PI*$();k[D]=_*Math.cos(R)*b.noise,k[D+1]=_*Math.sin(R)*b.noise}let O=w*2654435761>>>0;for(let D=0;D<S*I;D++)O^=O<<13,O^=O>>>17,O^=O<<5,U[D]=P[D]+k[O>>>0&A-1]}else for(let $=0;$<S*I;$++)U[$]=P[$];return U}function Re(b,S,I,M){let w=Math.max(1,Math.ceil(M*3)),z=new Float32Array(2*w+1),P=0;for(let A=-w;A<=w;A++)z[A+w]=Math.exp(-A*A/(2*M*M)),P+=z[A+w];for(let A=0;A<z.length;A++)z[A]/=P;let U=new Float32Array(S*I),$=2*w+1;for(let A=0;A<I;A++){let k=A*S;for(let O=0;O<S;O++){let D=0;if(O>=w&&O<S-w){let _=k+O-w;for(let R=0;R<$;R++)D+=b[_+R]*z[R]}else for(let _=-w;_<=w;_++){let R=O+_;R=R<0?0:R>=S?S-1:R,D+=b[k+R]*z[_+w]}U[k+O]=D}}b.fill(0);for(let A=0;A<I;A++){let k=A*S;for(let O=-w;O<=w;O++){let D=A+O;D=D<0?0:D>=I?I-1:D;let _=D*S,R=z[O+w];for(let j=0;j<S;j++)b[k+j]+=U[_+j]*R}}}function Ee(b,S,I={}){let M=Number(S);if(!(M>0))throw new Error("Field camera tags: the tag size must be a positive number of inches");let w=h(b,I.codes||r),z=M/8,P=I.margin??.25,U=Math.max(.14,Math.min(.4,M*.05)),$=_=>String(Math.round(_*1e4)/1e4),A=M*1.25+2*P,k=M*1.25+2*P+U*2,O=[];for(let _=0;_<10;_++){let R=0;for(;R<10;){if(w[_*10+R]){R++;continue}let j=R;for(;R<10&&!w[_*10+R];)R++;O.push(`<rect x="${$(P+j*z)}" y="${$(P+_*z)}" width="${$((R-j)*z)}" height="${$(z)}"/>`)}}let D=`Tag ${b} \xB7 ${$(M)} in`;return`<svg xmlns="http://www.w3.org/2000/svg" width="${$(A)}in" height="${$(k)}in" viewBox="0 0 ${$(A)} ${$(k)}"><rect width="${$(A)}" height="${$(k)}" fill="#fff"/><g fill="#000" shape-rendering="crispEdges">${O.join("")}</g><text x="${$(A/2)}" y="${$(P+M*1.25+U*1.3)}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="${$(U)}" text-anchor="middle" fill="#000">${D}</text></svg>`}return{CODES:r,BIT_X:t,BIT_Y:e,cells:h,detect:Ce,synth:_e,printSheet:Ee,homography:G}})});var xr={};Lr(xr,{deflateRawSync:()=>Ut,deflateSync:()=>lr});var Er=At(()=>{Te();kt()});var gt=et((br,mt)=>{Te();(function(t,e){let r=e();typeof mt=="object"&&mt.exports?mt.exports=r:t.DeckFieldPrint=r})(typeof globalThis=="object"?globalThis:br,()=>{"use strict";let t=wr(),e=null;try{e=Pt()}catch{}let r=()=>(Er(),Br(xr)),o=Object.freeze({minSize:30,maxSize:200,defaultSize:64,maxTags:8,maxId:586}),h=Object.freeze({thickness:6,arm:88,armWidth:25,holes:[27,76],holeDiameter:4.5,holeSides:48}),g=Object.freeze({thickness:3}),N=1.2,T=256,Z=4,W=[1,1,1],G=[0,0,0],ee=i=>i?.codes||e||t.CODES,re=(i,a)=>t.cells(i,a),ce=i=>`${i[0].toFixed(5)},${i[1].toFixed(5)}`;function ve(i,a,u,x){let v=[],m=l=>l*i/10;for(let l=0;l<10;l++)for(let y=0;y<10;y++){let C=a+m(y),f=a+m(y+1),c=u+i-m(l+1),n=u+i-m(l);v.push({pts:[[C,c],[f,c],[f,n],[C,n]],cell:{r:l,c:y,white:!!x[l*10+y]}})}return v}function me(i,a,u,x,v,m,l,y){let C=[[u,x],[i,x],[i,a],[u,a]].map(n=>({p:n,a:Ce(Math.atan2(n[1]-m,n[0]-v))})),f=n=>{let p=Math.cos(n),d=Math.sin(n),s=1/0;return p>1e-12&&(s=Math.min(s,(u-v)/p)),p<-1e-12&&(s=Math.min(s,(i-v)/p)),d>1e-12&&(s=Math.min(s,(x-m)/d)),d<-1e-12&&(s=Math.min(s,(a-m)/d)),[v+p*s,m+d*s]},c=[];for(let n=0;n<y;n++){let p=2*Math.PI*n/y,d=2*Math.PI*(n+1)/y,s=[v+l*Math.cos(p),m+l*Math.sin(p)],E=[v+l*Math.cos(d),m+l*Math.sin(d)],F=C.filter(q=>q.a>p+1e-9&&q.a<d-1e-9).sort((q,H)=>q.a-H.a).map(q=>q.p);c.push({pts:je([s,f(p),...F,f(d),E]),arm:!0})}return c}let Ce=i=>(i%=2*Math.PI,i<0?i+2*Math.PI:i),je=i=>i.filter((a,u)=>ce(a)!==ce(i[(u+i.length-1)%i.length]));function Pe(){let{arm:i,armWidth:a,holes:[u,x],holeDiameter:v,holeSides:m}=h,l=v/2,y=(u+x)/2;return[...me(0,0,y,a,u,a/2,l,m),...me(y,0,i,a,x,a/2,l,m),...me(-a,-y,0,0,-a/2,-u,l,m),...me(-a,-i,0,-y,-a/2,-x,l,m)]}function qe(i,a,u,x){let v=re(i,x);return a==="robot"?ve(u,-u/2,-u/2,v):[...ve(u,-u,0,v),...Pe()]}function xe(i){let{arm:a,armWidth:u}=h;return[[-i,0],[-u,0],[-u,-a],[0,-a],[0,0],[a,0],[a,u],[0,u],[0,i],[-i,i]]}function Me(){let{arm:i,armWidth:a,holes:u,holeDiameter:x,holeSides:v}=h,m=x/2,l=(y,C)=>{let f=[];for(let c=v;c>0;c--){let n=2*Math.PI*c/v;f.push([y+m*Math.cos(n),C+m*Math.sin(n)])}return f};return[...u.map(y=>l(y,a/2)),...u.map(y=>l(-a/2,-y))]}function ze(i,a){let u=new Uint8Array(100),x=m=>!u[m]&&!!i[m]===a,v=[];for(let m=0;m<10;m++)for(let l=0;l<10;l++){if(!x(m*10+l))continue;let y=l+1;for(;y<10&&x(m*10+y);)y++;let C=m+1;for(;C<10;){let f=!0;for(let c=l;c<y;c++)if(!x(C*10+c)){f=!1;break}if(!f)break;C++}for(let f=m;f<C;f++)for(let c=l;c<y;c++)u[f*10+c]=1;v.push([m,l,C,y])}return v}function we(i,a,u,x,v){let m=a==="robot"?g.thickness:h.thickness,l=a==="robot"?-x/2:-x,y=a==="robot"?-x/2:0,C=[[l,y],[l+x,y],[l+x,y+x],[l,y+x]],f=a==="robot"?C:xe(x),c=a==="robot"?[]:Me();if(u==="one-colour")return[{outer:f,holes:c,z0:0,z1:m,colour:G,name:"Holder"}];let n=re(i,v),p=s=>s*x/10,d=[{outer:f,holes:c,z0:0,z1:m-N,colour:G,name:"Black"}];if(a!=="robot"){let{arm:s,armWidth:E}=h,F=Me(),q=h.holes.length;d.push({outer:[[0,0],[s,0],[s,E],[0,E]],holes:F.slice(0,q),z0:m-N,z1:m,colour:G,name:"Black"}),d.push({outer:[[-E,-s],[0,-s],[0,0],[-E,0]],holes:F.slice(q),z0:m-N,z1:m,colour:G,name:"Black"})}for(let s of[!0,!1])for(let[E,F,q,H]of ze(n,s)){let X=l+p(F),V=l+p(H),B=y+x-p(q),se=y+x-p(E);d.push({outer:[[X,B],[V,B],[V,se],[X,se]],holes:[],z0:m-N,z1:m,colour:s?W:G,name:s?"White":"Black"})}return d}let le=i=>{let a=Math.round(i*1e6)/1e6,u=String(Object.is(a,-0)?0:a);return/[.eE]/.test(u)?u:u+"."},ne=i=>`'${String(i).replace(/'/g,"''").replace(/[^\x20-\x7e]/g,"")}'`;function Ne(i,a,u={}){let x=u.kind||"two-colour",v=he(u.sizeMm),m=ee(u),l=`Torque tag ${i} ${a}`,y=[],C=0,f=be=>(y.push(`#${++C}=${be};`),`#${C}`),c=f("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");f(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${c})`);let n=f(`PRODUCT_CONTEXT('',${c},'mechanical')`),p=f(`PRODUCT(${ne(l)},${ne(l)},'',(${n}))`);f(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`);let d=f(`PRODUCT_DEFINITION_FORMATION('','',${p})`),s=f(`PRODUCT_DEFINITION_CONTEXT('part definition',${c},'design')`),E=f(`PRODUCT_DEFINITION('design','',${d},${s})`),F=f(`PRODUCT_DEFINITION_SHAPE('','',${E})`),q=f("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))"),H=f("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))"),X=f("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())"),V=f(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),${q},'distance_accuracy_value','confusion accuracy')`),B=f(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${V}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${q},${H},${X}))REPRESENTATION_CONTEXT('Context3D','3D context in millimetres'))`),se=be=>f(`CARTESIAN_POINT('',(${be.map(le).join(",")}))`),ie=be=>f(`DIRECTION('',(${be.map(le).join(",")}))`),ge=f(`AXIS2_PLACEMENT_3D('',${se([0,0,0])},${ie([0,0,1])},${ie([1,0,0])})`),ue={},ye=be=>ue[be.join()]||=ie(be),Ae=[],Ue=[],Oe=new Map,Fe=be=>{let Ve=be.join();if(Oe.has(Ve))return Oe.get(Ve);let rt=f(`COLOUR_RGB(${ne(be[0]?"White":"Black")},${be.map(le).join(",")})`),Se=f(`FILL_AREA_STYLE_COLOUR('',${rt})`),Ke=f(`FILL_AREA_STYLE('',(${Se}))`),Qe=f(`SURFACE_STYLE_FILL_AREA(${Ke})`),Tt=f(`SURFACE_SIDE_STYLE('',(${Qe}))`),Mt=f(`SURFACE_STYLE_USAGE(.BOTH.,${Tt})`),Ze=f(`PRESENTATION_STYLE_ASSIGNMENT((${Mt}))`);return Oe.set(Ve,Ze),Ze};for(let be of we(i,a,x,v,m)){let Ve=Be(be,{add:f,point:se,unit:ye});Ae.push(Ve),Ue.push(f(`STYLED_ITEM('color',(${Fe(be.colour)}),${Ve})`))}let Xe=f(`ADVANCED_BREP_SHAPE_REPRESENTATION(${ne(l)},(${ge},${Ae.join(",")}),${B})`);f(`SHAPE_DEFINITION_REPRESENTATION(${F},${Xe})`),f(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${Ue.join(",")}),${B})`);let We=`${l}.step`;return["ISO-10303-21;","HEADER;",`FILE_DESCRIPTION((${ne(`${l}, ${v} mm tag, ${x}`)}),'2;1');`,`FILE_NAME(${ne(We)},'2026-01-01T00:00:00',(''),(''),'Torque','Torque','');`,"FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));","ENDSEC;","DATA;",...y,"ENDSEC;","END-ISO-10303-21;",""].join(`
`)}function Be({outer:i,holes:a,z0:u,z1:x,name:v},{add:m,point:l,unit:y}){let C=[i,...a],f=C.map(V=>V.map(B=>[m(`VERTEX_POINT('',${l([B[0],B[1],u])})`),m(`VERTEX_POINT('',${l([B[0],B[1],x])})`)])),c=(V,B)=>{let se=[B[0]-V[0],B[1]-V[1],B[2]-V[2]],ie=Math.hypot(...se);return m(`LINE('',${l(V)},${m(`VECTOR('',${y(se.map(ge=>Math.round(ge/ie*1e9)/1e9))},${le(ie)})`)})`)},n=(V,B,se,ie)=>m(`EDGE_CURVE('',${V},${B},${c(se,ie)},.T.)`),p=[],d=[],s=[];C.forEach((V,B)=>{p[B]=[],d[B]=[],s[B]=[],V.forEach((se,ie)=>{let ge=V[(ie+1)%V.length];p[B][ie]=n(f[B][ie][0],f[B][(ie+1)%V.length][0],[se[0],se[1],u],[ge[0],ge[1],u]),d[B][ie]=n(f[B][ie][1],f[B][(ie+1)%V.length][1],[se[0],se[1],x],[ge[0],ge[1],x]),s[B][ie]=n(f[B][ie][0],f[B][ie][1],[se[0],se[1],u],[se[0],se[1],x])})});let E=(V,B)=>m(`ORIENTED_EDGE('',*,*,${V},${B?".T.":".F."})`),F=(V,B,se)=>m(`PLANE('',${m(`AXIS2_PLACEMENT_3D('',${l(V)},${y(B)},${y(se)})`)})`),q=(V,B)=>m(`ADVANCED_FACE('',(${V.join(",")}),${B},.T.)`),H=(V,B)=>m(`${B?"FACE_OUTER_BOUND":"FACE_BOUND"}('',${m(`EDGE_LOOP('',(${V.join(",")}))`)},.T.)`),X=[];return X.push(q(C.map((V,B)=>H(V.map((se,ie)=>E(d[B][ie],!0)),B===0)),F([i[0][0],i[0][1],x],[0,0,1],[1,0,0]))),X.push(q(C.map((V,B)=>H(V.map((se,ie)=>E(p[B][V.length-1-ie],!1)),B===0)),F([i[0][0],i[0][1],u],[0,0,-1],[1,0,0]))),C.forEach((V,B)=>V.forEach((se,ie)=>{let ge=(ie+1)%V.length,ue=V[ge],ye=[ue[0]-se[0],ue[1]-se[1]],Ae=Math.hypot(...ye),Ue=[Math.round(ye[1]/Ae*1e9)/1e9,Math.round(-ye[0]/Ae*1e9)/1e9,0],Oe=[Math.round(ye[0]/Ae*1e9)/1e9,Math.round(ye[1]/Ae*1e9)/1e9,0];X.push(q([H([E(p[B][ie],!0),E(s[B][ge],!0),E(d[B][ie],!1),E(s[B][ie],!1)],!0)],F([se[0],se[1],u],Ue,Oe)))})),m(`MANIFOLD_SOLID_BREP(${ne(v||"")},${m(`CLOSED_SHELL('',(${X.join(",")}))`)})`)}function Ie(i){let a=new Map;for(let x of i)for(let v of x.pts)a.set(ce(v),v);let u=[...a.values()];return i.map(x=>{let v=[];return x.pts.forEach((m,l)=>{let y=x.pts[(l+1)%x.pts.length],C=y[0]-m[0],f=y[1]-m[1],c=C*C+f*f;v.push(m);let n=[];for(let p of u){let d=((p[0]-m[0])*C+(p[1]-m[1])*f)/c;if(d<=1e-9||d>=1-1e-9)continue;let s=m[0]+d*C-p[0],E=m[1]+d*f-p[1];s*s+E*E<1e-12&&n.push([d,p])}n.sort((p,d)=>p[0]-d[0]).forEach(([,p])=>v.push(p))}),{...x,pts:je(v)}})}function Ge(i){let a=new Map,u=[],x=s=>{let E=ce(s);return a.has(E)||(a.set(E,u.length),u.push(s)),a.get(E)},v=i.map(s=>({ids:s.pts.map(x),z:s.z,pts:s.pts})),m=new Map;v.forEach((s,E)=>s.ids.forEach((F,q)=>m.set(`${F}>${s.ids[(q+1)%s.ids.length]}`,E)));let l=[...new Set(v.flatMap(s=>s.z))].sort((s,E)=>s-E),y=new Map;v.forEach((s,E)=>s.ids.forEach(F=>{y.has(F)||y.set(F,[]),y.get(F).push(E)}));let C=(s,E,F)=>{let q=v[s],H=q.ids.indexOf(F),X=q.ids.length,V=q.ids[(H+1)%X],B=q.ids[(H+X-1)%X];return m.get(`${V}>${F}`)===E||m.get(`${F}>${B}`)===E},f=new Map,c=[],n=[],p=(s,E,F)=>{let[q,H]=v[s].z;return F?q<=E+1e-9&&H>E+1e-9:q<E-1e-9&&H>=E-1e-9};function d(s,E,F,q){let H=`${s}|${E}`,X=f.get(H);if(!X){let B=[];for(let ue of y.get(s))for(let ye of[0,1])p(ue,E,ye)&&B.push([ue,ye]);let se=B.map((ue,ye)=>ye),ie=ue=>se[ue]===ue?ue:se[ue]=ie(se[ue]);for(let ue=0;ue<B.length;ue++)for(let ye=ue+1;ye<B.length;ye++){let[Ae,Ue]=B[ue],[Oe,Fe]=B[ye];(Ae===Oe&&Ue!==Fe||Ae!==Oe&&Ue===Fe&&C(Ae,Oe,s))&&(se[ie(ue)]=ie(ye))}let ge=new Map;X=new Map,B.forEach(([ue,ye],Ae)=>{let Ue=ie(Ae);ge.has(Ue)||(ge.set(Ue,c.length),c.push([u[s][0],u[s][1],E])),X.set(`${ue}/${ye}`,ge.get(Ue))}),f.set(H,X)}let V=X.get(`${F}/${q}`);if(V===void 0)throw Error("field camera print: a mesh corner has no solid");return V}return v.forEach((s,E)=>{let[F,q]=s.z,H=s.ids.length,X=s.pts.reduce((ie,ge)=>ie+ge[0],0)/H,V=s.pts.reduce((ie,ge)=>ie+ge[1],0)/H,B=c.push([X,V,q])-1,se=c.push([X,V,F])-1;for(let ie=0;ie<H;ie++){let ge=s.ids[ie],ue=s.ids[(ie+1)%H];n.push([B,d(ge,q,E,0),d(ue,q,E,0)]),n.push([se,d(ue,F,E,1),d(ge,F,E,1)]);let ye=m.get(`${ue}>${ge}`),Ae=ye===void 0?null:v[ye],Ue=Ae?[[F,Math.min(q,Ae.z[0])],[Math.max(F,Ae.z[1]),q]]:[[F,q]];for(let[Oe,Fe]of Ue){if(Fe-Oe<1e-9)continue;let Xe=[Oe,...l.filter(We=>We>Oe+1e-9&&We<Fe-1e-9),Fe];for(let We=0;We+1<Xe.length;We++){let be=Xe[We],Ve=Xe[We+1],rt=d(ge,be,E,1),Se=d(ue,be,E,1),Ke=d(ge,Ve,E,0),Qe=d(ue,Ve,E,0);n.push([rt,Se,Qe],[rt,Qe,Ke])}}}}),{vertices:c,triangles:n}}function De(i,a,u,x,v){let m=a==="robot"?g.thickness:h.thickness,l=Ie(qe(i,a,x,v));if(u==="one-colour")return[{name:"Holder",colour:G,extruder:1,mesh:Ge(l.map(f=>({...f,z:[0,m]})))}];let y=l.filter(f=>f.cell?.white).map(f=>({...f,z:[m-N,m]})),C=l.map(f=>({...f,z:[0,f.cell?.white?m-N:m]}));return[{name:"White",colour:W,extruder:1,mesh:Ge(y)},{name:"Black",colour:G,extruder:2,mesh:Ge(C)}]}function _e(i,a){return i==="robot"?{outer:[[-a/2,-a/2],[a/2,-a/2],[a/2,a/2],[-a/2,a/2]]}:{outer:xe(a)}}let Re=(i,a)=>{let u=[1,0,-1,0][a],x=[0,1,0,-1][a];return[i[0]*u-i[1]*x,i[0]*x+i[1]*u]};function Ee(i,a,u){let x=!1;for(let v=0,m=i.length-1;v<i.length;m=v++){let[l,y]=i[v],[C,f]=i[m];y>u!=f>u&&a<(C-l)*(u-y)/(f-y)+l&&(x=!x)}return x}function b(i,a,u,x){let v=x[0]-u[0],m=x[1]-u[1],l=Math.max(0,Math.min(1,((i-u[0])*v+(a-u[1])*m)/(v*v+m*m)));return Math.hypot(u[0]+l*v-i,u[1]+l*m-a)}function S(i,a){let u=i.map(f=>f[0]),x=i.map(f=>f[1]),v=Math.floor(Math.min(...u)-a),m=Math.floor(Math.min(...x)-a),l=Math.ceil(Math.max(...u)+a),y=Math.ceil(Math.max(...x)+a),C=[];for(let f=m;f<y;f++)for(let c=v;c<l;c++){let n=c+.5,p=f+.5;(Ee(i,n,p)||i.some((d,s)=>b(n,p,d,i[(s+1)%i.length])<a+.71))&&C.push([c,f])}return{cells:C,x0:Math.min(...u),y0:Math.min(...x),x1:Math.max(...u),y1:Math.max(...x)}}let I=i=>{let a=Math.sqrt(i),u=Math.round(a);return a>u?u+1:u},M=T*1.2,w=2;function z(i,a){for(let u=w;u<T;u++)for(let x=w;x<T;x++)for(let v of a){let m=Math.round(x-v.r.x0),l=Math.round(u-v.r.y0);if(v.r.x1+m>T-w||v.r.y1+l>T-w)continue;let y=!0;for(let[C,f]of v.r.cells){let c=C+m,n=f+l;if(c>=0&&n>=0&&c<T&&n<T&&i[n*T+c]){y=!1;break}}if(y){for(let[C,f]of v.r.cells){let c=C+m,n=f+l;c>=0&&n>=0&&c<T&&n<T&&(i[n*T+c]=1)}return{q:v.q,x:m,y:l,poly:v.poly.map(C=>[C[0]+m,C[1]+l])}}}return null}let P=[18,28];function U(i,a){let u=i.flatMap((v,m)=>v.role==="corner"?[m]:[]),x=i.flatMap((v,m)=>v.role==="robot"?[m]:[]);if(u.length>4||x.length>1)return null;for(let v=8;v>=3;v--)for(let m=1;m<=3;m++){let l=a+m,y=Math.max(l+h.arm+v,T/2+a/2+v);if(l+y>T-h.armWidth-v)continue;let C=[[0,l,y],[3,y,T-l],[2,T-l,T-y],[1,T-y,l]],f=[];u.forEach((d,s)=>{let[E,F,q]=C[s];f[d]={q:E,x:F,y:q,plate:0,poly:_e("corner",a).outer.map(H=>{let X=Re(H,E);return[X[0]+F,X[1]+q]})}}),x.forEach(d=>{f[d]={q:0,x:T/2,y:T/2,plate:0,poly:_e("robot",a).outer.map(s=>[s[0]+T/2,s[1]+T/2])}});let c=f.filter(Boolean).map(d=>d.poly),n=[[0,0],[P[0],0],[P[0],P[1]],[0,P[1]]];if(c.every(d=>d.every(([s,E])=>s>=1&&E>=1&&s<=T-1&&E<=T-1))&&c.every((d,s)=>$(d,n)>=1&&c.every((E,F)=>F<=s||$(d,E)>=v-1e-9)))return{places:f,plates:1}}return null}function $(i,a){if(i.some(v=>Ee(a,v[0],v[1]))||a.some(v=>Ee(i,v[0],v[1])))return 0;let u=(v,m,l)=>(m[0]-v[0])*(l[1]-v[1])-(m[1]-v[1])*(l[0]-v[0]),x=1/0;for(let v=0;v<i.length;v++){let m=i[v],l=i[(v+1)%i.length];for(let y=0;y<a.length;y++){let C=a[y],f=a[(y+1)%a.length];if(u(m,l,C)*u(m,l,f)<0&&u(C,f,m)*u(C,f,l)<0)return 0;x=Math.min(x,b(m[0],m[1],C,f),b(l[0],l[1],C,f),b(C[0],C[1],m,l),b(f[0],f[1],m,l))}}return x}function A(i,a){let u=U(i,a);if(u)return u;let x=[],v=[],m={},l=()=>{let f=new Uint8Array(T*T),c=Math.ceil(P[0]+Z/2),n=Math.ceil(P[1]+Z/2);for(let p=0;p<n;p++)f.fill(1,p*T,p*T+c);return f},y=i.map((f,c)=>c).sort((f,c)=>(i[f].role==="robot")-(i[c].role==="robot")||f-c);for(let f of y){let{role:c}=i[f],n=m[c]||=[0,1,2,3].map(d=>{let s=_e(c,a).outer.map(E=>Re(E,d));return{q:d,poly:s,r:S(s,Z/2)}}),p=null;for(let d=0;d<x.length&&!p;d++){let s=z(x[d],n);s&&(p={...s,plate:d})}if(!p){let d=l(),s=z(d,n);if(x.push(d),s)p={...s,plate:x.length-1};else{let E=n[0],F=T/2-(E.r.x0+E.r.x1)/2,q=T/2-(E.r.y0+E.r.y1)/2;d.fill(1),p={q:0,x:F,y:q,poly:E.poly.map(H=>[H[0]+F,H[1]+q]),plate:x.length-1,oversize:!0}}}v[f]=p}let C=I(x.length);for(let f of v){let c=f.plate%C*M,n=-Math.floor(f.plate/C)*M;f.x+=c,f.y+=n,f.poly=f.poly.map(p=>[p[0]+c,p[1]+n])}return{places:v,plates:x.length}}let k=i=>String(i).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"),O=i=>{let a=Math.round(i*1e5)/1e5;return String(Object.is(a,-0)?0:a)},D=i=>"#"+i.map(a=>Math.round(a*255).toString(16).padStart(2,"0")).join("").toUpperCase()+"FF";function _(i,a={}){let u=a.kind||"two-colour",x=he(a.sizeMm),v=ee(a),m=te(i),{places:l,plates:y}=A(m,x),C=u!=="one-colour",c=['  <basematerials id="1">',...(C?[["White",W],["Black",G]]:[["Holder",G]]).map(([B,se])=>`   <base name="${B}" displaycolor="${D(se)}"/>`),"  </basematerials>"],n=[],p=[],d=[],s=2;m.forEach((B,se)=>{let ie=De(B.id,B.role,u,x,v),ge=`Tag ${B.id} ${B.role}`,ue=_e(B.role,x).outer,ye=(Math.min(...ue.map(Se=>Se[0]))+Math.max(...ue.map(Se=>Se[0])))/2,Ae=(Math.min(...ue.map(Se=>Se[1]))+Math.max(...ue.map(Se=>Se[1])))/2,Ue=[];ie.forEach((Se,Ke)=>{let Qe=s++;Ue.push(Qe);let Tt=Se.mesh.vertices.map(Ze=>`     <vertex x="${O(Ze[0]-ye)}" y="${O(Ze[1]-Ae)}" z="${O(Ze[2])}"/>`),Mt=Se.mesh.triangles.map(Ze=>`     <triangle v1="${Ze[0]}" v2="${Ze[1]}" v3="${Ze[2]}"/>`);c.push(`  <object id="${Qe}" name="${k(`${ge} ${Se.name.toLowerCase()}`)}" type="model" pid="1" pindex="${C?Ke:0}">`,"   <mesh>","    <vertices>",...Tt,"    </vertices>","    <triangles>",...Mt,"    </triangles>","   </mesh>","  </object>")});let Oe=s++;c.push(`  <object id="${Oe}" name="${k(ge)}" type="model">`,"   <components>",...Ue.map(Se=>`    <component objectid="${Se}"/>`),"   </components>","  </object>");let Fe=l[se],Xe=[1,0,-1,0][Fe.q],We=[0,1,0,-1][Fe.q],be=Re([ye,Ae],Fe.q),Ve=be[0]+Fe.x,rt=be[1]+Fe.y;n.push(`  <item objectid="${Oe}" transform="${[Xe,We,0,-We,Xe,0,0,0,1,Ve,rt,0].map(O).join(" ")}" printable="1"/>`),p.push(`  <object id="${Oe}">`,`    <metadata key="name" value="${k(ge)}"/>`,'    <metadata key="extruder" value="1"/>',...ie.flatMap((Se,Ke)=>[`    <part id="${Ue[Ke]}" subtype="normal_part">`,`      <metadata key="name" value="${k(Se.name)}"/>`,'      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>',`      <metadata key="extruder" value="${Se.extruder}"/>`,"    </part>"]),"  </object>"),(d[Fe.plate]||=[]).push("    <model_instance>",`      <metadata key="object_id" value="${Oe}"/>`,'      <metadata key="instance_id" value="0"/>',"    </model_instance>")});let E=['<?xml version="1.0" encoding="UTF-8"?>','<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',' <metadata name="Title">Torque field camera tags</metadata>',' <metadata name="Designer">Torque</metadata>',` <metadata name="Description">${k(`AprilTag 36h11 holders, ${x} mm tags, ${C?"two colours: filament 1 white, filament 2 black":"one colour"}.`)}</metadata>`," <resources>",...c," </resources>"," <build>",...n," </build>","</model>",""].join(`
`),F=Array.from({length:y},(B,se)=>["  <plate>",`    <metadata key="plater_id" value="${se+1}"/>`,'    <metadata key="plater_name" value=""/>','    <metadata key="locked" value="false"/>',...d[se]||[],"  </plate>"]).flat(),q=['<?xml version="1.0" encoding="UTF-8"?>',"<config>",...p,...F,"</config>",""].join(`
`);return{bytes:L([["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="config" ContentType="text/xml"/>
</Types>
`],["_rels/.rels",`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`],["3D/3dmodel.model",E],["Metadata/model_settings.config",q]]),plates:y,oversize:l.filter(B=>B.oversize).length,places:l}}let R=(()=>{let i=new Uint32Array(256);for(let a=0;a<256;a++){let u=a;for(let x=0;x<8;x++)u=u&1?3988292384^u>>>1:u>>>1;i[a]=u>>>0}return i})();function j(i,a=4294967295){let u=a;for(let x=0;x<i.length;x++)u=R[(u^i[x])&255]^u>>>8;return u}let Y=i=>(j(i)^4294967295)>>>0;function L(i){let a=[],u=[],x=0;for(let[l,y]of i){let C=ae.isBuffer(y)?y:ae.from(y,"utf8"),f=r().deflateRawSync(C,{level:9}),c=ae.from(l,"utf8"),n=Y(C),p=ae.alloc(30);p.writeUInt32LE(67324752,0),p.writeUInt16LE(20,4),p.writeUInt16LE(2048,6),p.writeUInt16LE(8,8),p.writeUInt16LE(0,10),p.writeUInt16LE(23454,12),p.writeUInt32LE(n,14),p.writeUInt32LE(f.length,18),p.writeUInt32LE(C.length,22),p.writeUInt16LE(c.length,26),p.writeUInt16LE(0,28),a.push(p,c,f);let d=ae.alloc(46);d.writeUInt32LE(33639248,0),d.writeUInt16LE(20,4),d.writeUInt16LE(20,6),d.writeUInt16LE(2048,8),d.writeUInt16LE(8,10),d.writeUInt16LE(0,12),d.writeUInt16LE(23454,14),d.writeUInt32LE(n,16),d.writeUInt32LE(f.length,20),d.writeUInt32LE(C.length,24),d.writeUInt16LE(c.length,28),d.writeUInt32LE(x,42),u.push(d,c),x+=30+c.length+f.length}let v=ae.concat(u),m=ae.alloc(22);return m.writeUInt32LE(101010256,0),m.writeUInt16LE(i.length,8),m.writeUInt16LE(i.length,10),m.writeUInt32LE(v.length,12),m.writeUInt32LE(x,16),ae.concat([...a,v,m])}let oe=600,K=i=>Math.round(i/25.4*oe);function fe(i,a={}){let u=he(a.sizeMm),x=re(i,ee(a)),v=K(u),m=H=>Math.round(H*v/10),l=2,y=new Uint8Array(v);for(let H=0;H<10;H++)y.fill(H,m(H),m(H+1));let C=m(1),f=C*.25,c=C*.75,n=C*.35,p=(H,X)=>X>=f&&X<c&&Math.abs(H+.5-v/2)<=n*(X+.5-f)/(c-f),d=ae.alloc((v+1)*v);for(let H=0;H<v;H++){let X=H*(v+1);d[X]=0;for(let V=0;V<v;V++){let B=V<l||H<l||V>=v-l||H>=v-l;d[X+1+V]=B||p(V,H)?200:x[y[H]*10+y[V]]?255:0}}let s=(H,X)=>{let V=ae.from(H,"latin1"),B=ae.alloc(4),se=ae.alloc(4);return B.writeUInt32BE(X.length),se.writeUInt32BE(Y(ae.concat([V,X]))),ae.concat([B,V,X,se])},E=ae.alloc(13);E.writeUInt32BE(v,0),E.writeUInt32BE(v,4),E[8]=8,E[9]=0,E[10]=0,E[11]=0,E[12]=0;let F=Math.round(oe/.0254),q=ae.alloc(9);return q.writeUInt32BE(F,0),q.writeUInt32BE(F,4),q[8]=1,ae.concat([ae.from([137,80,78,71,13,10,26,10]),s("IHDR",E),s("pHYs",q),s("IDAT",r().deflateSync(d,{level:9})),s("IEND",ae.alloc(0))])}function pe(i){let a=he(i),u=Math.round(a*.8*100)/100;return[`Torque field camera tags, ${a} mm, one colour`,"","These files are for holders printed in one colour, with the tag printed on paper and taped on top.","This is not recommended. Paper curls, shines under the field lights and wears, so Torque reads these tags less reliably than tags printed in two colours. Choose two colours in the tag setup under Calibrate \u2192 Field if your printer can.","","To make the paper tags:",'1. Print each picture (Torque tag <number>.png) at 100 % (actual size). Turn off "fit to page" or any scaling.',`2. Check with a ruler that the black square measures ${u} mm across. If it does not, the picture was scaled: print it again at actual size.`,"3. Cut each tag out on the thin grey line around it.","4. Tape each one flat on the top of its block, the right way up. The small grey triangle in the white border points to the top of the tag.","   Corner blocks: lay the block flat with one arm pointing right and the other pointing towards you, so the square is at the back left. Put the triangle along the square's back edge.","   The robot's block: put the triangle towards the front of the robot.","5. Tape all the way to the edges so nothing lifts.","","The STEP files open in CAD programs in millimetres. The .3mf file opens in Bambu Studio with every piece on one plate.",""].join(`\r
`)}function he(i){let a=i==null||i===""?o.defaultSize:Number(i);if(!Number.isFinite(a)||a<o.minSize||a>o.maxSize)throw Error(`The tag size must be from ${o.minSize} to ${o.maxSize} mm.`);return a}function te(i){if(!Array.isArray(i)||!i.length)throw Error("Choose at least one tag to print.");if(i.length>o.maxTags)throw Error(`Torque makes at most ${o.maxTags} tags at a time.`);return i.map(a=>{let u=Number(a?.id),x=a?.role;if(!Number.isInteger(u)||u<0||u>o.maxId)throw Error(`Tag ids go from 0 to ${o.maxId}.`);if(x!=="corner"&&x!=="robot")throw Error("Each tag is either a corner or the robot.");return{id:u,role:x}})}function J(i,a){return`Torque field camera tags (${O(he(a))} mm, ${i==="one-colour"?"one colour":"two colours"})`}function Q({kind:i,sizeMm:a,tags:u,codes:x}={}){if(i!=="two-colour"&&i!=="one-colour")throw Error("Choose two colours or one colour.");let v=he(a),m=te(u),l={kind:i,sizeMm:v,codes:x},y=m.map(f=>({name:`Torque tag ${f.id} ${f.role}.step`,data:ae.from(Ne(f.id,f.role,l),"utf8")})),C=_(m,l);if(y.push({name:"Torque field camera tags.3mf",data:C.bytes}),i==="one-colour"){for(let f of[...new Set(m.map(c=>c.id))])y.push({name:`Torque tag ${f}.png`,data:fe(f,l)});y.push({name:"README.txt",data:ae.from(pe(v),"utf8")})}return{folder:J(i,v),files:y,plates:C.plates,oversize:C.oversize}}return{LIMITS:o,CORNER:h,ROBOT:g,FACE:N,PLATE:T,DPI:oe,step:Ne,threeMf:_,png:fe,pngSize:K,readme:pe,makeFiles:Q,folderName:J,crc32:Y,zipFiles:L,_internal:{layout:qe,splitLayout:Ie,meshPart:Ge,pieceParts:De,pieceSolids:we,rects:ze,arrange:A,cornerOutline:xe}}})});var Sr=et((Dn,Ar)=>{"use strict";Te();var jt=ur(),lt=dr(),ct=gr(),Dt=8090;function yt(t){let e=String(t??"").trim();if(!e)throw Error("Type the Raspberry Pi\u2019s address, for example raspberrypi.local or 192.168.1.20.");if(e.length>300)throw Error("That address is too long.");let r=/^([a-z][a-z0-9+.-]*):\/\//i.exec(e);if(r){if(r[1].toLowerCase()!=="http")throw Error("Use the Pi\u2019s plain address. Torque reaches it over http.");e=e.slice(r[0].length)}if(e=e.replace(/\/+$/,""),/[/?#@\\\s]/.test(e))throw Error("Type only the Pi\u2019s address and port, with nothing after them.");let o=/^([^:]+)(?::(\d{1,5}))?$/.exec(e);if(!o)throw Error("That is not an address Torque can use.");let h=o[1].toLowerCase(),g=o[2]===void 0?Dt:Number(o[2]);if(!(g>=1&&g<=65535))throw Error("The port must be a number from 1 to 65535.");if(/^\d{1,3}(\.\d{1,3}){3}$/.test(h)){if(h.split(".").some(T=>Number(T)>255||T.length>1&&T[0]==="0"))throw Error("That IP address is not valid.")}else{let T=h.split(".");if(h.length>253||/^[\d.]+$/.test(h)||T.some(Z=>!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(Z)))throw Error("That is not an address Torque can use.")}return{host:h,port:g,text:g===Dt?h:`${h}:${g}`}}var vt=class{constructor(e,{limit:r=8*1024*1024}={}){this.onFrame=e,this.limit=r,this.buf=ae.alloc(0)}push(e){for(this.buf=this.buf.length?ae.concat([this.buf,e]):ae.from(e);;){let r=this.buf.indexOf(rn);if(r<0){this.trim();return}let o=this.buf.subarray(0,r).toString("latin1"),h=/content-length:\s*(\d+)/i.exec(o.slice(o.lastIndexOf("--")>=0?o.lastIndexOf("--"):0)),g=-1;if(h){let T=Number(h[1]);if(this.buf.length<r+T)return this.cap();g=r+T}else{let T=this.buf.indexOf(nn,r+2);if(T<0)return this.cap();g=T+2}let N=this.buf.subarray(r,g);this.buf=this.buf.subarray(g);try{this.onFrame(ae.from(N))}catch{}}}trim(){this.buf.length>4096&&(this.buf=this.buf.subarray(this.buf.length-4096))}cap(){this.buf.length>this.limit&&(this.buf=ae.alloc(0))}},rn=ae.from([255,216,255]),nn=ae.from([255,217]);function Tr(t,e,r,o=2e3){return new Promise((h,g)=>{let N=jt.get({host:t,port:e,path:r,timeout:o,headers:{Accept:"application/json"}},T=>{if(T.statusCode!==200)return T.resume(),g(Error(`The Pi answered with error ${T.statusCode}.`));let Z=0,W=[];T.on("data",G=>{Z+=G.length,Z>65536?(N.destroy(),g(Error("The Pi sent too much."))):W.push(G)}),T.on("end",()=>{try{h(JSON.parse(ae.concat(W).toString("utf8")))}catch{g(Error("That is not a Torque field camera."))}})});N.on("timeout",()=>N.destroy(Object.assign(Error("timeout"),{code:"ETIMEDOUT"}))),N.on("error",T=>g(qt(T,t)))})}var qt=(t,e)=>t.code==="ETIMEDOUT"?Error(`Torque could not reach ${e} within 2 seconds. Check that the Pi is on and on the same network as this computer.`):t.code==="ENOTFOUND"?Error(`Torque could not find ${e} on this network. Check the address.`):t.code==="ECONNREFUSED"?Error(`${e} is there, but nothing answers on that port. Check that the field camera service is running on the Pi.`):t.message?.startsWith("The Pi")||t.message?.startsWith("That is")?t:Error(`Torque could not reach ${e}: ${t.message}`);async function on(t){let e=yt(t),r=await Tr(e.host,e.port,"/status.json");if(!r||r.app!=="torque-field-camera")throw Error("Something answers at that address, but it is not a Torque field camera.");return{address:e.text,version:String(r.version??""),camera:String(r.camera??""),width:Number(r.width)||0,height:Number(r.height)||0,fps:Number(r.fps)||0,ok:!!r.ok,error:r.error?String(r.error):""}}var Rt=class{constructor(e){this.send=e,this.req=null,this.latest=null,this.waiting=!1,this.seq=0,this.epoch=0}start(e){let r=yt(e);this.stop();let o=++this.epoch;return new Promise((h,g)=>{let N=this.req=jt.get({host:r.host,port:r.port,path:"/stream.mjpg",timeout:5e3},T=>{if(T.statusCode!==200||!/multipart/i.test(T.headers["content-type"]||""))return T.resume(),N.destroy(),g(Error("The Pi did not send a video stream."));N.setTimeout(1e4);let Z=new vt(W=>{o===this.epoch&&(this.latest={seq:++this.seq,receivedAt:Date.now(),bytes:W},this.pump())});T.on("data",W=>{o===this.epoch&&Z.push(W)}),T.on("end",()=>{o===this.epoch&&this.ended("The Pi stopped sending pictures.")}),h({address:r.text})});N.on("timeout",()=>N.destroy(Object.assign(Error("timeout"),{code:"ETIMEDOUT"}))),N.on("error",T=>{if(o!==this.epoch)return;let Z=qt(T,r.host);this.req===N&&N.res&&this.ended(Z.message),g(Z)})})}pump(){if(this.waiting||!this.latest)return;let e=this.latest;this.latest=null,this.waiting=!0,this.send(e)}ack(){this.waiting=!1,this.pump()}ended(e){this.req=null,this.latest=null,this.waiting=!1,this.send({ended:!0,error:e})}stop(){this.epoch++;let e=this.req;this.req=null,this.latest=null,this.waiting=!1;try{e?.destroy()}catch{}}};function sn(t){let e=ct.join(__dirname,"..","examples","field-camera-pi");if(!lt.existsSync(e))throw Error("The Raspberry Pi files are missing from this copy of Torque.");let r=ct.join(t,"field-camera-pi");lt.cpSync(e,r,{recursive:!0,force:!0});try{lt.chmodSync(ct.join(r,"install.sh"),493)}catch{}return r}function Mr(t){let e=gt(),r=e.LIMITS,o=t&&typeof t=="object"?t:{};if(o.kind!=="two-colour"&&o.kind!=="one-colour")throw Error("Choose two colours or one colour.");let h=o.sizeMm===void 0?r.defaultSize:o.sizeMm;if(typeof h!="number"||!Number.isFinite(h)||h<r.minSize||h>r.maxSize)throw Error(`The tag size must be from ${r.minSize} to ${r.maxSize} mm.`);if(!Array.isArray(o.tags)||!o.tags.length)throw Error("Choose at least one tag to print.");if(o.tags.length>r.maxTags)throw Error(`Torque makes at most ${r.maxTags} tags at a time.`);let g=o.tags.map(N=>{if(!N||typeof N!="object"||!Number.isInteger(N.id)||N.id<0||N.id>r.maxId)throw Error(`Tag numbers go from 0 to ${r.maxId}.`);if(N.role!=="corner"&&N.role!=="robot")throw Error("Each tag is either a corner or the robot.");return{id:N.id,role:N.role}});return{kind:o.kind,sizeMm:h,tags:g}}async function an(t,{chooseFolder:e}){let r=Mr(t),o=gt(),h=await e();if(!h)return null;let g=o.makeFiles(r),N=ct.join(h,g.folder);lt.mkdirSync(N,{recursive:!0});for(let T of g.files)lt.writeFileSync(ct.join(N,T.name),T.data);return{folder:N,files:g.files.map(T=>T.name),plates:g.plates,oversize:g.oversize}}async function ln(t){let e=t&&typeof t=="object"?t:{},r=yt(e.address),o=(g,N,T,Z)=>{if(!Number.isInteger(g)||g<N||g>T)throw Error(`The ${Z} must be a whole number from ${N} to ${T}.`);return g},h=JSON.stringify({width:o(e.width,160,4096,"width"),height:o(e.height,120,2160,"height"),fps:o(e.fps,1,60,"frame rate")});return new Promise((g,N)=>{let T=!1,Z=jt.request({host:r.host,port:r.port,path:"/settings",method:"POST",agent:!1,timeout:2e3,headers:{"Content-Type":"application/json","Content-Length":ae.byteLength(h),Accept:"application/json"}},W=>{let G=0,ee=[];W.on("data",re=>{G+=re.length,G>65536?(Z.destroy(),N(Error("The Pi sent too much."))):ee.push(re)}),W.on("end",()=>{let re=null;try{re=JSON.parse(ae.concat(ee).toString("utf8"))}catch{}if(W.statusCode!==200)return N(Error(re?.error?`The Pi did not take those settings: ${re.error}`:`The Pi answered with error ${W.statusCode}.`));if(!re||re.app!=="torque-field-camera")return N(Error("Something answers at that address, but it is not a Torque field camera."));g({address:r.text,version:String(re.version??""),camera:String(re.camera??""),width:Number(re.width)||0,height:Number(re.height)||0,fps:Number(re.fps)||0,ok:!!re.ok,error:re.error?String(re.error):""})})});Z.on("socket",W=>W.once("connect",()=>{T=!0,Z.setTimeout(8e3)})),Z.on("timeout",()=>Z.destroy(Object.assign(Error("timeout"),{code:T?"ESLOW":"ETIMEDOUT"}))),Z.on("error",W=>N(W.code==="ESLOW"?Error(`${r.host} took the settings but did not answer within 8 seconds. Check the camera on the Pi.`):qt(W,r.host))),Z.end(h)})}Ar.exports={DEFAULT_PORT:Dt,parseAddress:yt,MjpegSplitter:vt,getJson:Tr,status:on,piSettings:ln,PiStream:Rt,savePiFiles:sn,checkPrint:Mr,makeFiles:an}});Te();kt();var ot=Ht(Sr()),zr=Ht(gt());var Ir=`#!/usr/bin/env python3
"""Torque field camera: serves a USB webcam as MJPEG for Calibrate -> Field camera.

Standard library plus OpenCV (apt install python3-opencv). The Pi does not read tags.
"""
import argparse
import json
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

RETRY_SECONDS = 4


class Source:
    """Holds the latest JPEG. One capture thread feeds every client."""

    def __init__(self, args):
        self.args = args
        self.cond = threading.Condition()
        self.jpeg = None
        self.seq = 0
        self.ok = False
        self.error = "The camera has not started yet."
        self.width = args.width
        self.height = args.height
        self.fps_target = args.fps
        self.camera = args.camera
        self.fps = 0.0
        self.generation = 0      # bumped when settings change
        self.applied = 0         # generation the capture loop has acted on
        self.stop = False
        self.test_bytes = None
        if args.test_image:
            with open(args.test_image, "rb") as f:
                self.test_bytes = f.read()
            self.camera = "test image"

    def publish(self, jpeg):
        now = time.monotonic()
        with self.cond:
            if self.jpeg is not None and now > self.last:
                inst = 1.0 / (now - self.last)
                self.fps = inst if self.fps == 0 else self.fps * 0.9 + inst * 0.1
            self.last = now
            self.jpeg = jpeg
            self.seq += 1
            self.ok = True
            self.error = ""
            self.cond.notify_all()

    last = 0.0

    def fail(self, message):
        with self.cond:
            self.ok = False
            self.error = message
            self.fps = 0.0
            self.jpeg = None
            self.cond.notify_all()

    def status(self):
        with self.cond:
            return {
                "app": "torque-field-camera",
                "version": 1,
                "camera": self.camera if isinstance(self.camera, str) else str(self.camera),
                "width": self.width,
                "height": self.height,
                "fps": round(self.fps, 1),
                "ok": self.ok,
                "error": self.error,
            }

    def wait_frame(self, after_seq, timeout=2.0):
        with self.cond:
            self.cond.wait_for(lambda: self.seq != after_seq or self.stop, timeout)
            return self.jpeg, self.seq

    def apply_settings(self, width, height, fps, camera):
        with self.cond:
            self.width, self.height, self.fps_target = width, height, fps
            if not self.test_bytes:
                self.camera = camera
            self.generation += 1
            gen = self.generation
            self.cond.notify_all()
        deadline = time.monotonic() + 5
        with self.cond:
            while self.applied < gen and time.monotonic() < deadline:
                self.cond.wait(0.2)

    def run(self):
        if self.test_bytes:
            self.run_test()
        else:
            self.run_camera()

    def run_test(self):
        while not self.stop:
            with self.cond:
                self.applied = self.generation
                fps = max(1, self.fps_target)
            self.publish(self.test_bytes)
            time.sleep(1.0 / fps)

    def run_camera(self):
        try:
            import cv2
        except ImportError:
            self.fail("OpenCV is not installed. Run: sudo apt install python3-opencv")
            while not self.stop:
                time.sleep(RETRY_SECONDS)
            return
        while not self.stop:
            with self.cond:
                gen = self.generation
                index, w, h, fps = self.camera, self.width, self.height, self.fps_target
            cap = None
            try:
                cap = cv2.VideoCapture(index, cv2.CAP_V4L2)
                if not cap.isOpened():
                    raise RuntimeError("no camera")
                cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
                cap.set(cv2.CAP_PROP_FRAME_WIDTH, w)
                cap.set(cv2.CAP_PROP_FRAME_HEIGHT, h)
                cap.set(cv2.CAP_PROP_FPS, fps)
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                with self.cond:
                    self.applied = gen
                    self.cond.notify_all()
                bad = 0
                size_set = False
                while not self.stop and gen == self.generation:
                    got, frame = cap.read()
                    if not got or frame is None:
                        bad += 1
                        if bad > 30:
                            raise RuntimeError("no frames")
                        time.sleep(0.05)
                        continue
                    bad = 0
                    if not size_set:
                        fh, fw = frame.shape[:2]
                        with self.cond:
                            self.width, self.height = fw, fh
                        size_set = True
                    okj, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, self.args.quality])
                    if okj:
                        self.publish(buf.tobytes())
            except Exception:
                self.fail("Torque cannot read camera %s. Check that the webcam is plugged into the Pi. "
                          "The Pi will keep trying." % (index,))
            finally:
                if cap is not None:
                    cap.release()
            with self.cond:
                self.applied = max(self.applied, gen)
                self.cond.notify_all()
                changed = gen != self.generation
            if not changed:
                for _ in range(RETRY_SECONDS * 5):
                    if self.stop or gen != self.generation:
                        break
                    time.sleep(0.2)


PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Torque field camera</title>
<style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#111;color:#eee}
main{max-width:1100px;margin:0 auto;padding:16px}
img{width:100%;height:auto;display:block;background:#000;border-radius:6px}
h1{font-size:1.4rem;margin:0 0 12px}
h2{font-size:1.1rem;margin:24px 0 6px}
code{background:#222;padding:2px 6px;border-radius:4px;font-size:1.05em}
.err{color:#ffb4a8}
</style></head><body><main>
<h1>Torque field camera</h1>
<img src="/stream.mjpg" alt="Live picture from the field camera">
<p id="state">Checking the camera.</p>
<h2>Address for Torque</h2>
<p>In Torque, open Calibrate \u2192 Field camera and type <code id="addr"></code> as the Pi's address.</p>
<h2>Aim the camera</h2>
<ol>
<li>Mount the camera high over the field.</li>
<li>Make sure all four corner tags and the robot are in the picture.</li>
<li>Avoid glare on the tags.</li>
</ol>
<script>
document.getElementById('addr').textContent = location.hostname + ' port ' + (location.port || '80');
async function tick(){
  var el = document.getElementById('state');
  try{
    var s = await (await fetch('/status.json')).json();
    if(s.ok){ el.className=''; el.textContent = 'Camera ' + s.camera + ' is sending ' + s.width + ' by ' + s.height + ' at ' + s.fps + ' frames per second.'; }
    else { el.className='err'; el.textContent = s.error || 'The camera is not sending a picture.'; }
  }catch(e){ el.className='err'; el.textContent = 'The Pi did not answer.'; }
}
tick(); setInterval(tick, 2000);
<\/script>
</main></body></html>
"""


def make_handler(source):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *a):
            pass

        def _headers(self, code, ctype, length=None, extra=()):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Cache-Control", "no-store")
            if length is not None:
                self.send_header("Content-Length", str(length))
            for k, v in extra:
                self.send_header(k, v)
            self.end_headers()

        def _send(self, code, ctype, body):
            self._headers(code, ctype, len(body))
            self.wfile.write(body)

        def _json(self, code, obj):
            self._send(code, "application/json", json.dumps(obj).encode())

        def do_OPTIONS(self):
            self._headers(204, "text/plain", 0, [
                ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
                ("Access-Control-Allow-Headers", "Content-Type")])

        def do_GET(self):
            path = self.path.split("?", 1)[0]
            try:
                if path in ("/", "/index.html"):
                    self._send(200, "text/html; charset=utf-8", PAGE.encode())
                elif path == "/status.json":
                    self._json(200, source.status())
                elif path == "/snapshot.jpg":
                    jpeg, _ = source.wait_frame(-1, 3.0)
                    if jpeg is None:
                        self._json(503, source.status())
                    else:
                        self._send(200, "image/jpeg", jpeg)
                elif path == "/stream.mjpg":
                    self._stream()
                else:
                    self._json(404, {"error": "Not found."})
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, socket.timeout):
                self.close_connection = True

        def _stream(self):
            self.send_response(200)
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            seq = -1
            while not source.stop:
                jpeg, new_seq = source.wait_frame(seq, 5.0)
                if jpeg is None or new_seq == seq:
                    continue
                seq = new_seq
                self.wfile.write(b"--frame\\r\\nContent-Type: image/jpeg\\r\\nContent-Length: "
                                 + str(len(jpeg)).encode() + b"\\r\\n\\r\\n" + jpeg + b"\\r\\n")
                self.wfile.flush()

        def do_POST(self):
            try:
                if self.path.split("?", 1)[0] != "/settings":
                    return self._json(404, {"error": "Not found."})
                n = int(self.headers.get("Content-Length") or 0)
                if n <= 0 or n > 4096:
                    return self._json(400, {"error": "Send a small JSON body."})
                try:
                    body = json.loads(self.rfile.read(n))
                    if not isinstance(body, dict):
                        raise ValueError
                except ValueError:
                    return self._json(400, {"error": "The body is not valid JSON."})
                cur = source.status()

                def num(key, lo, hi, default):
                    v = body.get(key, default)
                    if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
                        raise ValueError("%s must be a whole number from %d to %d." % (key, lo, hi))
                    return v
                try:
                    w = num("width", 160, 4096, cur["width"])
                    h = num("height", 120, 2160, cur["height"])
                    f = num("fps", 1, 60, source.fps_target)
                    c = num("camera", 0, 63, source.camera if isinstance(source.camera, int) else 0)
                except ValueError as e:
                    return self._json(400, {"error": str(e)})
                source.apply_settings(w, h, f, c)
                self._json(200, source.status())
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, socket.timeout):
                self.close_connection = True

    return Handler


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 16

    def handle_error(self, request, client_address):
        pass  # clients that leave mid-stream are normal


def main():
    p = argparse.ArgumentParser(description="Serve a USB webcam to Torque as MJPEG.")
    p.add_argument("--port", type=int, default=8090)
    p.add_argument("--camera", type=int, default=0)
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--quality", type=int, default=80)
    p.add_argument("--test-image", default=None, help="serve this JPEG instead of a camera")
    args = p.parse_args()
    source = Source(args)
    threading.Thread(target=source.run, daemon=True).start()
    httpd = Server(("0.0.0.0", args.port), make_handler(source))
    print("Torque field camera on port %d" % args.port, flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        source.stop = True
        with source.cond:
            source.cond.notify_all()
        httpd.server_close()


if __name__ == "__main__":
    sys.exit(main())
`;var $r=`#!/usr/bin/env bash
# Installs the Torque field camera on a Raspberry Pi. Run with: sudo ./install.sh
set -euo pipefail

if [ "$(uname -s)" != "Linux" ]; then
  echo "This installer is for a Raspberry Pi running Linux." >&2
  exit 1
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "Run it with sudo: sudo ./install.sh" >&2
  exit 1
fi

HERE="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
DEST=/opt/torque-field-camera
PORT=8090
USER_NAME="\${SUDO_USER:-}"
if [ -z "$USER_NAME" ] || [ "$USER_NAME" = "root" ]; then
  USER_NAME=torque-camera
  if ! id "$USER_NAME" >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin "$USER_NAME"
  fi
fi
usermod -aG video "$USER_NAME"

apt-get update
apt-get install -y python3-opencv

mkdir -p "$DEST"
install -m 0755 "$HERE/server.py" "$DEST/server.py"

cat > /etc/systemd/system/torque-field-camera.service <<UNIT
[Unit]
Description=Torque field camera
After=network-online.target
Wants=network-online.target

[Service]
User=$USER_NAME
SupplementaryGroups=video
ExecStart=/usr/bin/python3 $DEST/server.py --port $PORT
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable torque-field-camera.service
systemctl restart torque-field-camera.service

ADDR="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "The Torque field camera is running."
echo "Open http://\${ADDR:-<pi-address>}:$PORT in Chrome to aim the camera."
echo "In Torque, open Calibrate -> Field camera and type \${ADDR:-<pi-address>} with port $PORT."
`;var Cr=`# Torque field camera for a Raspberry Pi

This turns a Raspberry Pi with a USB webcam into the camera for Calibrate \u2192 Field camera in Torque. The Pi only sends the picture. Torque reads the tags on your laptop.

## What you need

- A Raspberry Pi 4 or 5. A 3B+ works at a lower resolution.
- A USB webcam.
- The Pi on the same Wi-Fi or network as your laptop.

## Set it up

1. Copy this folder to the Pi, for example with \`scp -r field-camera-pi pi@raspberrypi.local:\`.
2. On the Pi, run \`cd field-camera-pi && sudo ./install.sh\`. It prints the Pi's address when it finishes.
3. On your laptop, open \`http://<pi-address>:8090\` in Chrome and aim the camera. Mount it high over the field, keep all four corner tags and the robot in the picture, and avoid glare on the tags.
4. In Torque, open Calibrate \u2192 Field camera and type the Pi's address and port 8090.

Running the installer again updates the service.

## Stop or remove it

- Stop: \`sudo systemctl stop torque-field-camera\`
- Start: \`sudo systemctl start torque-field-camera\`
- Uninstall: \`sudo systemctl disable --now torque-field-camera && sudo rm /etc/systemd/system/torque-field-camera.service && sudo rm -r /opt/torque-field-camera\`

## Pages

\`/\` setup page, \`/stream.mjpg\` live video, \`/snapshot.jpg\` one frame, \`/status.json\` camera state. \`server.py --help\` lists the options (port, camera, size, frame rate, JPEG quality).
`;function Nr(t,e){let r=Object.create(null);for(let{name:h,data:g}of e){let N=typeof g=="string"?ut(g):g,T=h==="install.sh"?33261:33188;r[t+"/"+h]=[N,{os:3,attrs:T<<16}]}let o=document.createElement("a");return o.href=URL.createObjectURL(new Blob([fr(r)],{type:"application/zip"})),o.download=t+".zip",o.click(),setTimeout(()=>URL.revokeObjectURL(o.href),6e4),o.download}async function un(){return Nr("field-camera-pi",[{name:"README.md",data:Cr},{name:"install.sh",data:$r},{name:"server.py",data:Ir}])}async function pn(t){let e=(0,zr.makeFiles)((0,ot.checkPrint)(t));return{folder:Nr(e.folder,e.files),files:e.files.map(r=>r.name),plates:e.plates,oversize:e.oversize}}function Lt(t){let{host:e,port:r,text:o}=(0,ot.parseAddress)(t),h=new URL("http://"+e+":"+r),g=/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(e)&&/^\d+(\.\d+){3}$/.test(e);if(h.hostname!==e||!(g||e.endsWith(".local")||!e.includes(".")))throw Error("Use the Pi\u2019s local network address, for example raspberrypi.local or 192.168.1.20.");return{origin:h.origin,address:o}}async function _r(t,e,r,o){try{return await fetch(t.origin+e,{signal:r,credentials:"omit",redirect:"error",cache:"no-store",mode:"cors",referrerPolicy:"no-referrer",...o?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(o)}:{}})}catch{throw r.aborted?r.reason:Error("Torque could not reach "+t.address+". Check the Pi\u2019s address, Wi-Fi and local network permission in your browser.")}}async function Or(t,e){let r=new AbortController,o=setTimeout(()=>r.abort(Error("The Pi took too long to answer.")),e?8e3:5e3);try{let h=await _r(t,e?"/settings":"/status.json",r.signal,e);if(!h.ok)throw Error("The Pi answered with error "+h.status+".");let g=h.body.getReader(),N=new Uint8Array(65536),T=0;for(;;){let{value:W,done:G}=await g.read();if(G)break;if(T+W.length>N.length)throw Error("The Pi sent too much data.");N.set(W,T),T+=W.length}let Z;try{Z=JSON.parse(new TextDecoder().decode(N.subarray(0,T)))}catch{}if(Z?.app!=="torque-field-camera")throw Error("That address did not return a Torque field camera.");return{address:t.address,version:String(Z.version??""),camera:String(Z.camera??""),width:Number(Z.width)||0,height:Number(Z.height)||0,fps:Number(Z.fps)||0,ok:!!Z.ok,error:String(Z.error||"")}}finally{clearTimeout(o),r.abort()}}var wt,xt,Et;document.addEventListener("submit",t=>{!t.isTrusted||!navigator.userActivation.isActive||!t.target.matches("[data-fc-piform]")||(wt=t.target.querySelector("[data-fc-pi]")?.value.trim(),setTimeout(()=>{wt=null},0))},!0);async function dn(t){if(wt!==t&&Et!==t)throw Error("Check the Pi address and press Connect.");wt=Et=xt=null;let e=Lt(t),r=await Or(e);return xt=e.address,r}var Ft=new Set,Le,mn=0;function Ur(t){for(let e of Ft)e(t)}function kr(t){if(t!==Le||t.waiting||!t.latest)return;let e=t.latest;t.latest=null,t.waiting=!0,Ur(e)}async function gn(){Le&&(Le.waiting=!1,kr(Le))}async function bt(){xt=null;let t=Le;Le=null,t&&(clearTimeout(t.timer),t.controller.abort())}function Pr(t,e){clearTimeout(t.timer),t.timer=setTimeout(()=>t.controller.abort(Error("The Pi stopped sending pictures.")),e)}async function vn(t,e){let r=new ot.MjpegSplitter(o=>{t.latest={bytes:o,receivedAt:Date.now(),seq:++mn},kr(t)});try{for(;t===Le;){Pr(t,1e4);let{done:o,value:h}=await e.read();if(t!==Le)return;if(o)throw Error("The Pi stopped sending pictures.");r.push(h)}}catch(o){if(Le!==t)return;let h=t.controller.signal.reason?.message||o.message;bt(),Ur({ended:!0,error:h})}}async function yn(t){let e=Lt(t);if(xt!==e.address)throw Error("Check the Pi address and press Connect.");bt();let r=Le={controller:new AbortController,address:e.address};Pr(r,5e3);try{let o=await _r(e,"/stream.mjpg",r.controller.signal);if(r!==Le)throw Error("Camera connection cancelled.");if(!o.ok||!/multipart\/x-mixed-replace/i.test(o.headers.get("Content-Type")||""))throw Error("The Pi did not send a video stream.");return vn(r,o.body.getReader()),{address:e.address}}catch(o){throw r===Le&&bt(),o}}async function wn(t,{width:e,height:r,fps:o}){let h=Lt(t);if(Le?.address!==h.address)throw Error("Connect to the camera before changing its settings.");for(let[T,Z,W]of[[e,160,4096],[r,120,2160],[o,1,60]])if(!Number.isInteger(T)||T<Z||T>W)throw Error("Choose a supported picture size and frame rate.");let g=Le,N=await Or(h,{width:e,height:r,fps:o});return g===Le&&(Et=h.address,setTimeout(()=>{Et=null},0)),N}window.TorqueCamera={cameraAccess:async()=>navigator.mediaDevices?.getUserMedia?"granted":"denied",manualPi:!0,piStatus:dn,piStart:yn,piStop:bt,piAck:gn,piSettings:wn,onPiFrame(t){return Ft.add(t),()=>Ft.delete(t)},makeFiles:pn,savePiFiles:un};})();
/*! Bundled license information:

three/examples/jsm/libs/fflate.module.js:
  (*!
  fflate - fast JavaScript compression/decompression
  <https://101arrowz.github.io/fflate>
  Licensed under MIT. https://github.com/101arrowz/fflate/blob/master/LICENSE
  version 0.8.2
  *)
*/
