// g++ -std=c++20 -O3 -march=native -ffp-contract=off -fopenmp league.cpp -o league
#include "game.hpp"
#include "strategy.hpp"
#include <chrono>
#include <fstream>
#include <iostream>
#include <sstream>
#include <iomanip>
#include <omp.h>

using namespace std;
Params parse(const string& json){
  if(json.size()<2||json.front()!='{'||json.back()!='}')throw runtime_error("Expected flat JSON object");
  stringstream ss(json.substr(1,json.size()-2));
  Params p;
  string kv;
  while(getline(ss,kv,',')){
    auto i=kv.find(':');
    auto key=kv.substr(1,i-2),value=kv.substr(i+1);
    p.set(key,value=="true"?1:value=="false"?0:stod(value));
  }
  return p;
}
struct Stats{
  long long games=0,draws=0,steps=0,ws=0,w2=0,ds=0,d2=0;
  struct Seat{long long seats=0,wins=0,score=0,flowers=0,zha=0,rob=0,pongs=0,kongs=0,paid=0;} side[2];
  string json()const{
    ostringstream s;
    s<<"\"games\":"<<games<<",\"draws\":"<<draws<<",\"steps\":"<<steps
     <<",\"ws\":"<<ws<<",\"w2\":"<<w2<<",\"ds\":"<<ds<<",\"d2\":"<<d2;
    for(int i:{0,1}){
      auto& q=side[i];
      s<<",\""<<(i?"variant":"control")<<"\":{\"seats\":"<<q.seats<<",\"wins\":"<<q.wins
       <<",\"score\":"<<q.score<<",\"flowers\":"<<q.flowers<<",\"zha\":"<<q.zha
       <<",\"rob\":"<<q.rob<<",\"pongs\":"<<q.pongs<<",\"kongs\":"<<q.kongs<<",\"paidAll\":"<<q.paid<<"}";
    }
    return s.str();
  }
};
struct Match {
  string name,c,v;
  int first,games,solo;
  Params params[2];
  template<bool trace>
  void run(int start,int n,Stats& s)const{
    for(int id=start;id<start+n;id++){
      int w=0,d=0;
      for(int flip=0;flip<(solo?4:2);flip++){
        auto who=[&](int seat)->int{return (solo?seat:seat%2)==flip;};
        if constexpr(trace)cout<<"{\"seed\":"<<id<<",\"flip\":"<<flip<<",\"solo\":"<<solo
          <<",\"control\":"<<c<<",\"variant\":"<<v<<",\"trace\":[";
        int step=0;
        auto r=play(id,[&](const View& g){
          int i=who(g.me);
          auto a=fy::Bot{g,params[i]}.decide();
          if(a.kind==PONG)s.side[i].pongs++;
          if(a.kind>=LIGHT&&a.kind<=ADD)s.side[i].kongs++;
          if constexpr(trace){
            if(step)cout<<",";
            cout<<"["<<g.me<<","<<a.kind<<","<<a.tile<<","<<g.tail<<","<<g.left<<",\"";
            for(int x:g.counts)cout<<x;
            cout<<"\",\"";
            for(int x:g.unseen)cout<<x;
            cout<<"\"]";
          }
          step++;
          return a;
        });
        assert(step==r.steps&&step>0&&step<=500);
        if constexpr(trace)cout<<"],\"delta\":["<<r.delta[0]<<","<<r.delta[1]<<","<<r.delta[2]<<","<<r.delta[3]
          <<"],\"winner\":"<<r.winner<<",\"kind\":"<<r.kind<<"}\n";
        s.games++;s.steps+=step;
        int balance=0;
        for(int j=0;j<4;j++){
          int i=who(j);
          s.side[i].seats++;
          s.side[i].score+=r.delta[j];
          balance+=r.delta[j];
          d+=r.delta[j]*(i?(solo?3:1):-1);
        }
        assert(balance==0);
        if(r.winner<0){s.draws++;continue;}
        const int i=who(r.winner);
        w+=i?(solo?3:1):-1;
        auto& t=s.side[i];
        t.wins++;
        if(r.kind==FLOWER){t.flowers++;if(r.from>=0)s.side[who(r.from)].paid++;}
        if(r.kind==ZHA)t.zha++;
        if(r.kind==ROB)t.rob++;
      }
      s.ws+=w;s.w2+=w*w;s.ds+=d;s.d2+=d*d;
    }
  }
};
int main(int argc,char** argv){
  ios::sync_with_stdio(false);
  if(argc!=4){cerr<<"league CONFIG THREADS TRACE_SEEDS\n";return 1;}
  ifstream f(argv[1]);
  int threads=stoi(argv[2]),trace=stoi(argv[3]);
  if(!f||threads<1||threads>64||trace<0)return 2;
  initDist();
  auto begin=chrono::steady_clock::now();
  int done=0;
  Match m;
  while(f>>m.name>>m.first>>m.games>>m.solo>>m.c>>m.v){
    m.params[0]=parse(m.c);m.params[1]=parse(m.v);
    int n=m.games/(m.solo?4:2);
    if(m.first<0||n<1||n*(m.solo?4:2)!=m.games)return 3;
    if(trace){Stats s;m.run<true>(m.first,min(n,trace),s);continue;}
    #pragma omp parallel for schedule(dynamic,1) num_threads(threads)
    for(int k=0;k<n;k+=500){
      Stats s;int size=min(n-k,500);
      m.run<false>(m.first+k,size,s);
      #pragma omp critical
      {
        cout<<"{\"name\":\""<<m.name<<"\",\"first\":"<<m.first+k<<",\"n\":"<<size<<","<<s.json()<<"}"<<endl;
        done+=s.games;
        if(done%100000==0)cerr<<done<<" games, "<<int(done/chrono::duration<double>(chrono::steady_clock::now()-begin).count())<<"/s\n";
      }
    }
    if(!trace)cerr<<m.name<<" done, total "<<done<<" games, "<<int(done/chrono::duration<double>(chrono::steady_clock::now()-begin).count())<<"/s\n";
  }
  return !f.eof();
}
