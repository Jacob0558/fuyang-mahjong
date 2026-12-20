#pragma once
#include "common.hpp"
#include <bit>
#include <stdexcept>
#include <string>
#include <cstring>
#include <cmath>

// Defaults omitted by a profile use the same settings as tools/league.js.
struct Params {
#define FIELDS(X) X(reserve,90) X(change,3) X(defense,10) X(call,0) X(keep,2) X(pair,2) X(quality,1) \
 X(cap,65) X(scale,1.6) X(future,0) X(look,0) X(setup,0) X(release,0) X(safeOnly,0) X(low,.55) \
 X(pongLow,0) X(zha,60) X(eager,0) X(skip,0) X(smooth,0) X(isolate,0) X(endWait,0) \
 X(seat,0) X(decline,0) X(cut,0) X(lastDraw,0) X(block,0) X(full,0) X(hold,0) X(swing,0) X(early,0) X(bad,0) X(risky,0) \
 X(protect,0) X(wide,0) X(learn,0) X(chain,0) X(honor,0) X(loss,0) X(pressure,0) X(river,0) X(persist,0) X(until,0)
#define FIELD(key,value) double key=value;
  FIELDS(FIELD)
#undef FIELD
  void set(const std::string& key,double val){
#define SET(k,v) if(key==#k){k=val;return;}
    FIELDS(SET)
#undef SET
    throw std::runtime_error("Unknown parameter: "+key);
  }
#undef FIELDS
};

namespace fy {
using Mask=uint64_t;
constexpr Mask bit(int t){return 1ULL<<t;}
constexpr Mask high=504ULL*(1+512+512*512);
constexpr Mask sides=112ULL*(1+512+512*512);
inline int pop(Mask& m){int i=std::countr_zero(m);m&=m-1;return i;}
struct Hand {
  int s[4];
  Mask cards=0,pairs=0,trips=0,fours=0,pongs;
  int open;
  explicit Hand(const View& g):pongs(g.pongs),open(g.open){
    std::memcpy(s,g.suits,sizeof s);
    for(int t=0;t<34;t++)if(g.counts[t]){
      cards|=bit(t);
      if(g.counts[t]==2)pairs|=bit(t);
      if(g.counts[t]==3)trips|=bit(t);
      if(g.counts[t]==4)fours|=bit(t);
    }
  }
  Mask held()const{return fours|(cards&pongs);}
  void remove(int t){
    const Mask m=bit(t);
    cards=(cards&~m)|((pairs|trips|fours)&m);
    pairs=(pairs&~m)|(trips&m);
    trips=(trips&~m)|(fours&m);
    fours&=~m;
    s[t/9]-=val(t);
  }
  void claim(int t){remove(t);remove(t);pongs|=bit(t);open++;}
  int dist()const{return distanceOf(s,open);}
  void replace(Action k,int tail){
    s[k.tile/9]-=val(k.tile)*(k.kind==DARK?4:k.kind==LIGHT?3:1);
    s[tail/9]+=val(tail);
    open+=k.kind!=ADD;
  }
  bool flower(Action k,int tail)const{auto h=*this;h.replace(k,tail);return h.dist()<0;}
};
struct Plan{
  double score=-1e8,outs=0,learn=0;
  int d=9,depth=9,tile=-1,live=0,progress=0;
};

struct Bot {
  const View& g;
  const Params& w;
  Mask seen=0;
  double pairValue(int t)const{
    static constexpr double offers[]={
  4.98,3.36,2.53,2.29,1.93,1.75,1.69,2.39,3.76,8.32,
  1.48,1.7,1.57,1.11,1.01,0.94,0.97,1.09,1.1,1.08,
  4.61,3.76,3.08,2.85,2.44,2.17,2.19,2.87,3.92,5.48,
  3.11,2.9,2.6,2.21,1.93,1.75,1.73,2.12,2.5,2.89,
  5.15,4.32,3.47,3.11,2.71,2.26,2.4,3.31,4.53,5.26,
  4.37,3.67,2.86,2.52,2.13,1.82,1.88,2.6,3.66,4.37,
  5.56,4,2.69,2.36,2.22,1.83,1.78,2.89,4.66,7.56,
  5.06,3.29,2.1,1.75,1.61,1.4,1.32,2.19,3.64,8.11
    };
    const int i=std::min(3,g.left/21)*20+(g.unseen[t]-1)*10+(t<27?t%9:9);
    return w.pair*(1+w.learn*(offers[i]/2.5-1));
  }
  int count(Mask m)const{
    int n=0;
    while(m)n+=g.unseen[pop(m)];
    return n;
  }
  double twoDraw(const Hand& h,Mask moves)const{
    double total=0;
    for(Mask m=moves;m;){
      int t=pop(m),best=0,pongBest=0;
      bool pair=h.pairs&bit(t);
      Hand a=h;
      a.s[t/9]+=val(t);
      for(Mask drops=h.cards&~bit(t);drops;){
        int x=pop(drops);
        a.s[x/9]-=val(x);
        if(a.dist()==0){
          auto choices=advances(a.s,a.open,0)&moves&high;
          best=std::max(best,count(choices)-int(bool(choices&bit(t))));
          if(pair&&choices){
            a.s[t/9]-=3*val(t);
            auto p=distanceOf(a.s,a.open+1)==0?(advances(a.s,a.open+1,0)&choices):0;
            pongBest=std::max(pongBest,count(p)-int(bool(p&bit(t))));
            a.s[t/9]+=3*val(t);
          }
        }
        a.s[x/9]+=val(x);
      }
      total+=g.unseen[t]*(best+(pongBest?pairValue(t)*pongBest:0));
    }
    return total;
  }
  void flowers(const Hand& h,Plan& p,double regular)const{
    const int tail=g.tail;
    if(tail>=27&&!g.unseen[tail]&&!(h.cards&bit(tail)))return;
    Mask waits=0,improve=0,darkWait=0,darkImprove=0;
    int strongest=0,n1=0;
    for(Mask held=h.held();held;){
      int t=pop(held);
      bool dark=h.fours&bit(t);
      auto a=h;
      a.replace({dark?DARK:ADD,t},tail);
      int d=a.dist();
      Mask moves=advances(a.s,a.open,d)&seen;
      int n=count(moves);
      if(!n)continue;
      p.depth=std::min(p.depth,d);
      double bonus=w.reserve+(dark?22:normal(t)?-12:0);
      int extra=0;
      if(d==0){
        waits|=moves;
        if(dark)darkWait|=moves;
        for(Mask m=moves&(h.pairs|h.trips|h.fours);m;){
          int u=pop(m);
          a.s[u/9]-=2*val(u);
          if(distanceOf(a.s,a.open+1)<0)extra+=g.unseen[u]*10;
          a.s[u/9]+=2*val(u);
        }
      }
      if(d==1){
        p.progress=std::max(p.progress,n);
        improve|=moves;
        if(dark)darkImprove|=moves;
        strongest=std::max(strongest,n*(dark?4:3));n1++;
      }
      p.score=std::max(p.score,-100*d+std::min(65.,n*(d?1.6:7))+bonus+extra);
    }
    p.score+=12+std::min(0.,regular-p.score)*.08;
    p.live=count(waits);
    int payout=3*p.live+count(darkWait);
    if(p.live)p.score+=100+payout*2;
    const int progress=3*count(improve&~waits)+count(darkImprove&~waits);
    p.learn=-.050509*p.live+1.947911*payout+.056661*progress-.004699*strongest
            -.074675*std::popcount(improve)-.184531*n1-.086359*(p.depth==1);
  }
  Plan assess(const Hand& h)const{
    const int tail=g.tail,d=h.dist();
    Mask moves=advances(h.s,h.open,d)&seen;
    if(d==0)moves&=high;
    double outs=0;
    for(Mask m=moves;m;){
      int t=pop(m);
      double factor=d&&!normal(t)?w.low:1;
      if(d&&w.pair&&(h.pairs&bit(t)))factor+=pairValue(t)+(normal(t)?0:w.pongLow);
      outs+=g.unseen[t]*factor;
    }
    Plan p;p.d=d;p.outs=outs;
    double score=!outs?-(d+1)*100-12:-d*100+std::min(w.cap,outs*(d?w.scale:7));
    if(d==1&&w.endWait){
      int n=count(moves&high);
      score+=n?std::min(n,12)*w.endWait:-10*w.endWait;
    }
    if(d>0&&w.smooth)score=-d*100+(outs?95*outs/(w.smooth+outs):-112);
    if(d==1&&w.look){
      double path=twoDraw(h,moves);
      if(w.chain&&(h.pongs&seen)){
        auto a=h;
        a.s[tail/9]+=val(tail);
        if(a.dist()==0){
          int best=0;
          for(Mask left=h.cards;left;){
            int x=pop(left);
            a.s[x/9]-=val(x);
            if(a.dist()==0){
              auto waits=advances(a.s,h.open,0)&seen;
              int ways=count(h.pongs)*count(waits)-count(waits&h.pongs);
              best=std::max(best,ways);
            }
            a.s[x/9]+=val(x);
          }
          path+=w.chain*best;
        }
      }
      score+=((path?-100+90*path/(100+path):-180)-score)*w.look;
    }
    const double regular=score;
    if((d>0?w.setup:w.future)&&(h.trips||h.pongs)){
      Hand a=h;a.s[tail/9]+=val(tail);
      if(a.dist()<d){
        int chance=count(h.pongs);
        if(!d){
          for(Mask m=h.trips&seen;m;){
            int t=pop(m);
            if(h.flower({LIGHT,t},tail))chance+=3*g.unseen[t];
          }
          if(chance)score=std::max(score,std::min(65.,chance*w.future+outs*7));
        }else score+=std::min(3,chance+2*std::popcount(h.trips&seen))*w.setup;
      }
    }
    p.score=score;
    if(g.left>1&&h.held())flowers(h,p,regular);
    if(g.unseen[tail]&&(h.pairs&bit(tail)))p.score+=w.zha;
    return p;
  }
  Plan discard(const Hand& h)const{
    Plan best,ready;
    Mask held=h.held();
    bool dual=std::popcount(held)>=2;
    int depth=9;
    Mask last=g.drawn>=0&&g.counts[g.drawn]==1?bit(g.drawn):0;
    Mask m=h.cards&~last;
    while(m||last){
      int t=m?pop(m):pop(last);
      auto a=h;a.remove(t);
      Plan p=assess(a);
      depth=std::min(depth,p.depth);
      double danger=g.left<=14&&!(g.rivers&bit(t))&&g.unseen[t]>=2?w.defense*(1+std::min(3,g.exposed)*.4):0;
      if(g.unseen[t]>=2){
        danger+=w.block*(g.unseen[t]==3?3:1);
        if(g.left<=14&&!(g.rivers&bit(t)))danger+=w.full*(g.unseen[t]==3?3:1);
      }
      if(w.hold&&t==g.tail&&g.unseen[t])danger+=w.hold;
      if(w.early&&p.d>=2&&normal(t))danger+=w.early;
      if(w.bad&&p.d>=2&&t>=27)danger-=w.bad;
      if(t>=27&&a.cards&bit(t))danger+=w.honor;
      if(g.rivers&bit(t))danger-=w.river;
      if((h.pairs&bit(t))&&g.unseen[t])danger+=w.pressure;
      double cost=g.left>1&&(held&bit(t))?(dual?(p.depth<=1?0:25):w.reserve+50-w.loss):0;
      double shape=0;
      if(p.d>0){
        // Match JS Set iteration and floating-point summation when the draw is last.
        Mask b=a.cards&(a.cards>>1)&sides;
        Mask final=g.drawn>=0&&g.counts[g.drawn]==1+(t==g.drawn)?b&bit(g.drawn):0;
        b&=~final;
        while(b||final){
          int x=b?pop(b):pop(final);shape+=(g.unseen[x-1]+g.unseen[x+2])*w.quality;
        }
        if(normal(t))shape-=w.isolate;
      }
      p.score=p.score-danger-cost+(dual?p.learn*6:0)+shape;
      if(p.score>best.score){best=p;best.tile=t;}
      if(!p.d&&p.outs>ready.outs){ready=p;ready.tile=t;}
    }
    if(w.protect&&(!w.until||g.left<=w.until)&&held&&depth>0&&ready.outs>=w.protect)best=ready;
    if(w.wide&&depth>0&&ready.outs>=w.wide&&ready.outs>best.outs*(!best.d))best=ready;
    best.depth=depth;
    return best;
  }
  static bool safe(Action k){return k.kind!=ADD||!normal(k.tile);}
  Action decide(){
    Action win,pong,ks[8];int nk=0;
    bool canDiscard=false;
    for(int i=0;i<g.n;i++){
      auto a=g.actions[i];
      if(a.kind>=SELF&&win.kind==PASS)win=a;
      if(a.kind==PONG)pong=a;
      if(a.kind==DISCARD)canDiscard=true;
      if(a.kind>=LIGHT&&a.kind<=ADD)ks[nk++]=a;
    }
    if((win.kind!=PASS&&win.kind!=SELF)||(!canDiscard&&pong.kind==PASS))return win;
    Hand h(g);
    Action direct;
    for(int i=0;i<nk;i++){
      auto k=ks[i];
      if(!h.flower(k,g.tail))continue;
      if(k.kind==DARK)return k;
      if(direct.kind==PASS||(!safe(direct)&&safe(k)))direct=k;
    }
    if(win.kind==SELF&&(direct.kind==PASS||!safe(direct)))return win;
    if(direct.kind!=PASS)return direct;
    if(w.eager&&nk)return ks[0];
    auto claimed=h;
    if(pong.kind==PONG){
      claimed.claim(pong.tile);
      for(Mask m=claimed.held();m;){
        int t=pop(m);
        if(claimed.flower({claimed.fours&bit(t)?DARK:ADD,t},g.tail))return pong;
      }
      if(w.lastDraw&&g.left==1&&((g.me-g.lastSeat+4)&3)==1)return {};
    }
    for(int t=0;t<34;t++)if(g.unseen[t])seen|=bit(t);
    const auto after=discard(claimed);
    Plan before;
    if(pong.kind==PONG){
      before=assess(h);
      if(before.live&&!after.live)return {};
    }
    if(nk==1){
      auto k=ks[0];
      if(w.protect&&(!w.until||g.left<=w.until)&&after.depth>0&&!after.d&&after.outs>=w.protect){
        if(pong.kind==PONG)return before.d==0&&before.outs>=after.outs?Action{}:pong;
        return {DISCARD,after.tile};
      }
      if(w.persist&&after.depth==1&&after.progress>=w.persist&&g.left>=8){
        if(pong.kind!=PONG)return {DISCARD,after.tile};
        if((w.skip&&after.score+w.skip<before.score)||(!before.d&&before.outs&&after.score<before.score))return {};
        return pong;
      }
      if(w.release&&after.depth>=w.release&&(!w.safeOnly||safe(k)||(w.risky&&g.left>=w.risky)))return k;
      if(w.swing&&after.depth==0&&safe(k)&&g.left<=w.swing&&after.live<=1)return k;
      if(g.left<=55&&g.left>=20&&!(h.cards&bit(g.tail))&&
         !(g.lastSeat==g.me&&g.last.kind>=PONG&&g.last.kind<=ADD)&&
         after.depth>w.keep&&(after.d!=0||!after.outs)){
        bool related=false;
        if(g.tail<27)for(int x=0;x<9;x++){
          int t=(g.tail/9)*9+x;
          if((h.cards&bit(t))&&std::abs(t-g.tail)<=2)related=true;
        }
        int pressure=std::min(3,g.exposed)+!g.unseen[g.tail]+1+(g.tail>=27);
        if(!related&&pressure>=w.change+(safe(k)?0:2))return k;
      }
    }
    if(pong.kind==PONG){
      if(nk){
        if(w.skip&&after.score+w.skip<before.score)return {};
        if(before.d==0&&before.outs&&after.score<before.score)return {};
        return pong;
      }
      if(before.d==0&&before.outs&&after.score<=before.score)return {};
      const int rel=(g.me-g.lastSeat+4)&3;
      const double bias=(rel-2)*w.seat-(rel==1?w.decline:0)+(rel==3?w.cut:0);
      return after.score+w.call+bias>=before.score?pong:Action{};
    }
    return {DISCARD,after.tile};
  }
};
}
