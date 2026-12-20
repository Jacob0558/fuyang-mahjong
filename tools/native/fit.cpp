// Estimate how frequently each pair is offered a pong on this seat's next decision.
// Counts are per visible pair, independent of the choice to accept the offer.
#include "strategy.hpp"
#include "game.hpp"
#include <iostream>
#include <omp.h>
int main(){
  initDist();
  Params p;p.pair=2.5;p.quality=.4;p.cap=95;p.scale=1;p.future=18;p.look=.65;
  p.setup=4;p.release=1;p.safeOnly=1;
  constexpr int N=1000000;
  long long trials[80]={},hit[80]={},expected[80]={};
  int draws=0,steps=0;
  #pragma omp parallel for num_threads(16) schedule(static) reduction(+:trials,hit,expected,draws,steps)
  for(int seed=26000000;seed<26000000+N;seed++){
    int label[4][34]={};
    uint64_t pending[4]={};
    const auto r=play(seed,[&](const View& v){
      auto& mask=pending[v.me];
      for(int i=0;i<v.n;i++){
        Action a=v.actions[i];
        if(a.kind==PONG&&(mask&fy::bit(a.tile)))hit[label[v.me][a.tile]]++;
      }
      mask=0;
      Action a=fy::Bot{v,p}.decide();
      if(a.kind==DISCARD){
        int all=0;
        for(int n:v.unseen)all+=n;
        for(int t=0;t<34;t++)if(t!=a.tile&&v.counts[t]==2&&v.unseen[t]){
          int bucket=std::min(3,v.left/21)*20+(v.unseen[t]-1)*10+(t<27?t%9:9);
          trials[bucket]++;
          expected[bucket]+=1000000LL*v.unseen[t]/all;
          label[v.me][t]=bucket;
          mask|=fy::bit(t);
        }
      }
      return a;
    });
    draws+=(r.winner<0);
    steps+=r.steps;
    assert(r.delta[0]+r.delta[1]+r.delta[2]+r.delta[3]==0);
  }
  std::cout<<"{\"start\":26000000,\"games\":"<<N<<",\"draws\":"<<draws<<",\"steps\":"<<steps<<",\"buckets\":[";
  for(int i=0;i<80;i++)std::cout<<(i?",":"")<<"["<<trials[i]<<","<<hit[i]<<","<<expected[i]<<"]";
  std::cout<<"]}\n";
}
