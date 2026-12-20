#pragma once
#include <algorithm>
#include <array>
#include <bitset>
#include <cassert>
#include <cstdint>
#include <stdexcept>
#include <unordered_map>
#include <vector>

// 与 strategy.js 相同的五进制编码及面子、将、搭子拆分。
// 单线程预计算一次，随后各对局只读共享表。
namespace fy_dist {
using Id = std::uint8_t;
using Bits = std::bitset<128>;
using Best = std::array<int,10>;
constexpr int numbered = 1953125, honors = 78125;
inline Id suitId[numbered], honorId[honors], joined[128][128];
inline std::int8_t answer[5][128];
// 低 8 位为拆分编号，其余位是该牌型第一组进张掩码的位置。
inline std::uint32_t suitMasks[numbered], honorMasks[honors];
inline Id category[5][128][128];
inline std::vector<std::uint16_t> masks;

struct Builder {
    struct State { int m,p,t; };
    std::vector<State> options[128];
    std::unordered_map<unsigned,Id> ids;
    Bits additions[128];
    std::vector<Bits> patterns[128];

    static void add(Best& best,int m,int p,int t) {
        if(m<=4 && p<=1) best[2*m+p]=std::max(best[2*m+p],std::min(t,4-m));
    }
    Id intern(Best& best) {
        unsigned key=0;
        for(int p=0;p<2;p++){
            int top=-1;
            for(int m=4;m>=0;m--){
                int& t=best[2*m+p];
                if(t<0) continue;
                if(2*m+t<=top) t=-1;
                else {
                    top=2*m+t;
                    key|=unsigned(t+1)<<(3*(2*m+p));
                }
            }
        }
        auto [it,fresh]=ids.emplace(key,Id(ids.size()+1));
        const Id id=it->second;
        if(!fresh) return id;
        if(id>=128) throw std::logic_error("shanten signature overflow");
        for(int i=0;i<10;i++) if(best[i]>=0) options[id].push_back({i/2,i%2,best[i]});
        for(int o=0;o<5;o++){
            int d=8;
            for(auto [m,p,t]:options[id]) d=std::min(d,8-2*(o+m)-p-std::min(4-o-m,t));
            answer[o][id]=std::int8_t(d);
        }
        return id;
    }

    // 枚举单门加牌前后的拆分。保留 15 张仅为 14 张手牌再试加一张。
    template<int N> void suits(Id (&table)[N]) {
        Best best{};
        best.fill(-1); best[0]=0;
        table[0]=intern(best);
        std::vector<Id> size(N);
        for(int c=1;c<N;c++){
            int n=c%5;
            size[c]=size[c/5]+n;
            if(size[c]>15) continue;
            if(!n){table[c]=table[c/5];continue;}
            best.fill(-1);
            auto choose=[&](int cost,int m,int p,int t){
                for(auto x:options[table[c-cost]]) add(best,x.m+m,x.p+p,x.t+t);
            };
            choose(1,0,0,0);
            if(n>=2){choose(2,0,1,0);choose(2,0,0,1);}
            if(n>=3) choose(3,1,0,0);
            if constexpr(N==numbered){
                bool near=c/5%5, gap=c/25%5;
                if(near) choose(6,0,0,1);
                if(gap) choose(26,0,0,1);
                if(near && gap) choose(31,1,0,0);
            }
            table[c]=intern(best);
        }
        for(int c=0;c<N;c++) if(size[c]<=14)
            for(int k=1;k<N;k*=5) if(c/k%5<4) additions[table[c]].set(table[c+k]);
    }
    void merge() {
        // 合并两门得到的编号也能与其余花色继续合并。
        for(unsigned i=1;i<=ids.size();i++) for(unsigned j=1;j<=i;j++){
            Best best{};
            best.fill(-1);
            for(auto x:options[i]) for(auto y:options[j]) add(best,x.m+y.m,x.p+y.p,x.t+y.t);
            joined[i][j]=joined[j][i]=intern(best);
        }
    }
    void group() {
        // 已知本门 i，其余三门的合并编号 j 和副露数 o 只影响哪些加牌能降低向听。
        // 将给出相同进张集合的 (o,j) 归为一类，避免为每种组合单存一份。
        for(unsigned i=1;i<=ids.size();i++) if(additions[i].any()){
            auto& rows=patterns[i];
            for(unsigned j=1;j<=ids.size();j++) for(int o=0;o<=4;o++){
                int d=answer[o][joined[i][j]];
                Bits row;
                for(unsigned k=1;k<=ids.size();k++)
                    if(additions[i][k] && answer[o][joined[k][j]]<d) row.set(k);
                auto found=std::find(rows.begin(),rows.end(),row);
                category[o][i][j]=Id(found-rows.begin());
                if(found==rows.end()) rows.push_back(row);
            }
        }
    }
    template<int N> void buildMasks(const Id (&table)[N],std::uint32_t (&entries)[N]) {
        for(int c=0;c<N;c++){
            Id id=table[c];
            if(!id) continue;
            if(masks.size()>=1u<<24) throw std::logic_error("shanten mask overflow");
            entries[c]=(std::uint32_t(masks.size())<<8)|id;
            Id next[9]={};
            for(int k=1,b=0;k<N;k*=5,b++) if(c/k%5<4) next[b]=table[c+k];
            for(const Bits& row:patterns[id]){
                unsigned bits=0;
                for(int b=0;b<9;b++) bits|=unsigned(row[next[b]])<<b;
                masks.push_back(std::uint16_t(bits));
            }
        }
    }
};

inline bool build() {
    Builder b;
    b.suits(suitId); b.suits(honorId);
    b.merge(); b.group();
    masks.reserve(3'000'000);
    b.buildMasks(suitId,suitMasks); b.buildMasks(honorId,honorMasks);
    return true;
}
} // namespace fy_dist

inline void initDist() {
    static const bool ready=fy_dist::build();
    (void)ready;
}

inline int distanceOf(const int* suits,int open) {
    using namespace fy_dist;
    const Id ab=joined[suitId[suits[0]]][suitId[suits[1]]];
    const Id cd=joined[suitId[suits[2]]][honorId[suits[3]]];
    return answer[open][joined[ab][cd]];
}

// d 由调用者提前算好，进张表在初始化时已按相同向听数比较。
inline std::uint64_t advances(const int* suits,int open,[[maybe_unused]] int d) {
    using namespace fy_dist;
    const auto a=suitMasks[suits[0]], b=suitMasks[suits[1]], c=suitMasks[suits[2]], h=honorMasks[suits[3]];
    const Id ab=joined[Id(a)][Id(b)], ch=joined[Id(c)][Id(h)];
    assert(answer[open][joined[ab][ch]]==d);
    const auto& cats=category[open];
    auto read=[&](std::uint32_t entry,Id others)->std::uint64_t {
        return masks[(entry>>8)+cats[Id(entry)][others]];
    };
    return read(a,joined[Id(b)][ch]) | (read(b,joined[Id(a)][ch])<<9)
         | (read(c,joined[Id(h)][ab])<<18) | (read(h,joined[Id(c)][ab])<<27);
}
