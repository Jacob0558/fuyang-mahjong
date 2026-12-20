#pragma once
#include "common.hpp"
#include <cstring>
#include <stdexcept>

// 离线单局。与 tools/league.js 一致，每局从东家坐庄开始。
namespace fy_game {

struct Random {
  uint32_t a,b,c,d;
  explicit Random(uint32_t seed) {
    auto mix=[&](){
      uint32_t x=(seed+=0x9e3779b9u);
      x=(x^(x>>16))*0x21f0aaadu;
      x=(x^(x>>15))*0x735a2d97u;
      return x^(x>>15);
    };
    a=mix(); b=mix(); c=mix(); d=mix();
    for(int i=0;i<12;++i) next();
  }
  uint32_t next(){
    const uint32_t t=a+b+d++;
    a=b^(b>>9); b=c+(c<<3); c=((c<<21)|(c>>11))+t;
    return t;
  }
  int pick(int n){return int((uint64_t(next())*n)>>32);}
};

struct Player {
  int count[34]={},suit[4]={};
  // JS 的可选暗杠按手牌插入顺序列出，补杠按碰牌的先后列出。
  uint8_t hand[14];
  int size=0,open=0,kongPoints=0,pongCount=0;
  Action melds[4];
  uint64_t pongs=0;
  void take(int t){
    hand[size++]=uint8_t(t);
    ++count[t]; suit[t/9]+=val(t);
  }
  void remove(int t,int n){
    assert(count[t]>=n);
    count[t]-=n; suit[t/9]-=n*val(t);
    int i=0;
    while(hand[i]!=t)++i;
    if(n==1){
      --size;
      std::memmove(hand+i,hand+i+1,size-i);
    }else{
      int j=i;
      while(i<size){
        int x=hand[i++];
        if(x==t&&n>0)--n;
        else hand[j++]=uint8_t(x);
      }
      size=j;
    }
  }
  bool complete() const {return distanceOf(suit,open)==-1;}
  bool rob(int t){
    suit[t/9]+=val(t);
    const bool ok=complete();
    suit[t/9]-=val(t);
    return ok;
  }
  void listKongs(View& v) const {
    uint64_t listed=0;
    for(int i=0;i<size;++i){
      int t=hand[i];
      if(count[t]!=4)continue;
      uint64_t bit=1ull<<t;
      if(!(listed&bit)){v.actions[v.n++]={DARK,t};listed|=bit;}
    }
    for(int i=0;i<open;++i)
      if(melds[i].kind==PONG&&count[melds[i].tile])v.actions[v.n++]={ADD,melds[i].tile};
  }
};

struct Table {
  Player players[4];
  View v;
  Result result;
  uint8_t wall[136];
  int head=0,back=135,totalPongs=0;
  int remaining[34];
  Action last;
  int lastSeat=-1;

  explicit Table(uint32_t seed){
    Random random(seed);
    const int firstDie=1+random.pick(6);
    const int sum=firstDie+1+random.pick(6);
    const int cut=((sum-1)&3)*34+sum*2;
    uint8_t deck[136];
    for(int i=0;i<136;++i)deck[i]=uint8_t(i%34);
    for(int i=135;i>0;--i)std::swap(deck[i],deck[random.pick(i+1)]);
    std::memcpy(wall,deck+cut,136-cut);
    std::memcpy(wall+136-cut,deck,cut);
    for(int n:{4,4,4,1})for(auto& p:players)
      for(int j=0;j<n;++j)p.take(wall[head++]);
    for(int& x:remaining)x=4;
    v.tail=wall[back];
    --remaining[v.tail];
  }

  template<class F> Action act(F& choose,int s,int drawn=-1){
    auto& p=players[s];
    v.me=s; v.left=back-head; v.drawn=drawn;
    v.pongs=p.pongs; v.open=p.open; v.exposed=totalPongs-p.pongCount;
    v.last=last; v.lastSeat=lastSeat;
    if(last.kind==DARK&&lastSeat!=s)v.last.tile=-1;
    std::memcpy(v.counts,p.count,sizeof(p.count));
    std::memcpy(v.suits,p.suit,sizeof(p.suit));
    for(int i=0;i<34;++i)v.unseen[i]=remaining[i]-p.count[i];
    for(int i=0;i<p.open;++i)
      if(p.melds[i].kind==DARK)v.unseen[p.melds[i].tile]-=4;
    const Action a=choose(static_cast<const View&>(v));
    bool legal=false;
    for(int i=0;i<v.n;++i)if(a.kind==v.actions[i].kind){
      if(a.kind==DISCARD ? (a.tile>=0&&a.tile<34&&p.count[a.tile]) : a.tile==v.actions[i].tile){
        legal=true;
        break;
      }
    }
    if(!legal||++result.steps>=500)throw std::runtime_error("invalid game action");
    if(a.kind!=PASS){last=a;lastSeat=s;}
    v.n=0;
    return a;
  }

  Result win(int s,Kind kind,int from=-1,bool robbedFlower=false){
    result.winner=s; result.kind=kind; result.from=from;
    if(kind==ROB){
      result.delta[s]=robbedFlower?9:3;
      result.delta[from]=-result.delta[s];
    }else{
      int unit=kind==ZHA?3:(kind==FLOWER?2:1)+players[s].kongPoints;
      if(from>=0)result.delta[from]=-3*unit;
      else for(int& x:result.delta)x=-unit;
      result.delta[s]=3*unit;
    }
    return result;
  }

  template<class F> Result run(F& choose){
    int s=0,payer=-1,added=-1;
    bool kong=false,afterPong=false;
    for(;;){
      auto& p=players[s];
      int drawn=-1;
      if(!afterPong){
        if(kong){
          drawn=v.tail;
          ++remaining[drawn];
          v.tail=wall[--back];
          --remaining[v.tail];
        }else drawn=wall[head++];
        p.take(drawn);
        const Kind kind=kong?FLOWER:SELF;
        bool ready=(kong||normal(drawn))&&p.complete();
        // 先取原杠后并翻下一张，再让别人按座次抢补杠的第四张。
        if(added>=0&&normal(added))for(int d=1;d<4;++d){
          const int other=(s+d)&3;
          if(!players[other].rob(added))continue;
          v.actions[v.n++]={ROB,added};
          v.actions[v.n++]={PASS};
          if(act(choose,other).kind==ROB)return win(other,ROB,s,ready);
        }
        int zha=-1;
        if(kong||!result.steps){
          for(int i=0;i<4;++i)if(players[i].count[v.tail]==3){zha=i;break;}
        }else if(drawn==v.tail&&p.count[drawn]==3)zha=s;
        if(zha>=0){
          const bool also=ready&&zha==s;
          const bool better=(kong?2:1)+p.kongPoints>3;
          if(also&&better)v.actions[v.n++]={kind,drawn};
          v.actions[v.n++]={ZHA,v.tail};
          if(also&&!better)v.actions[v.n++]={kind,drawn};
          v.actions[v.n++]={PASS};
          const Action a=act(choose,zha,zha==s?drawn:-1);
          if(a.kind==ZHA)return win(zha,ZHA);
          if(a.kind!=PASS)return win(s,kind,kong?payer:-1);
          if(zha==s)ready=false;
        }
        if(ready)v.actions[v.n++]={kind,drawn};
        if(!ready&&back==head)return result;
      }
      if(back>head)p.listKongs(v);
      v.actions[v.n++]={back>head?DISCARD:PASS};
      const Action a=act(choose,s,drawn);
      if(a.kind==PASS)return result;
      if(a.kind==SELF||a.kind==FLOWER)return win(s,a.kind,kong?payer:-1);
      // 点碰后紧接的第一次杠可以触发全包。再杠或出牌就清掉原点碰责任。
      if(!afterPong||a.kind==DISCARD)payer=-1;
      afterPong=false; added=-1;
      const int t=a.tile;
      const uint64_t bit=1ull<<t;
      if(a.kind==ADD){
        p.remove(t,1);
        for(int i=0;i<p.open;++i)if(p.melds[i].tile==t)p.melds[i]=a;
        p.pongs&=~bit;
        --p.pongCount; --totalPongs; --remaining[t];
        ++p.kongPoints;
        added=t; kong=true;
      }else if(a.kind==DARK){
        p.remove(t,4);
        p.melds[p.open++]=a;
        p.kongPoints+=2;
        kong=true;
      }else{
        p.remove(t,1);
        --remaining[t];
        const uint64_t rivers=v.rivers;
        v.rivers|=bit;
        const int from=s;
        s=(from+1)&3; kong=false;
        // 同一张牌最多只有一家能碰杠。响应时弃牌仍然算在牌河里。
        for(int d=1;d<4;++d){
          const int other=(from+d)&3;
          auto& q=players[other];
          if(q.count[t]<2)continue;
          if(q.count[t]==3)v.actions[v.n++]={LIGHT,t};
          v.actions[v.n++]={PONG,t};
          v.actions[v.n++]={PASS};
          const Action call=act(choose,other);
          if(call.kind==PASS)break;
          s=other;
          v.rivers=rivers;
          if(!(rivers&bit)&&back-head<=14)payer=from;
          const int n=call.kind==PONG?2:3;
          q.remove(t,n);
          remaining[t]-=n;
          q.melds[q.open++]=call;
          if(call.kind==PONG){
            q.pongs|=bit;
            ++q.pongCount; ++totalPongs;
            afterPong=true;
          }else{
            ++q.kongPoints;
            kong=true;
          }
          break;
        }
      }
    }
  }
};

} // namespace fy_game

template<class F> Result play(uint32_t seed,F&& choose){
  fy_game::Table table(seed);
  return table.run(choose);
}
