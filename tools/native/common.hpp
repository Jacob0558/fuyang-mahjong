#pragma once
#include <cstdint>
#include <algorithm>
#include <array>
#include <cassert>
#include "dist.hpp"

enum Kind { PASS, DISCARD, PONG, LIGHT, DARK, ADD, SELF, FLOWER, ROB, ZHA, DRAW };
struct Action { Kind kind=PASS; int tile=-1; };
inline bool normal(int t){return t<27 && t%9>=3;}
constexpr int powers[9]={1,5,25,125,625,3125,15625,78125,390625};
constexpr int val(int t){return powers[t%9];}
struct View {
  int me=0,tail=0,left=0,exposed=0;
  int counts[34]={},suits[4]={}; // own counts and encoding
  int unseen[34]={}; // remaining including all public melds and own hand
  uint64_t rivers=0; // 1<<tile if any river
  uint64_t pongs=0; // own pong tiles
  int open=0;
  int drawn=-1; // own latest draw or -1 after pong, pending etc
  Action last; int lastSeat=-1; // last event (excluding PASS)
  Action actions[12]; int n=0; // in G.choices order
};
struct Result {
  int winner=-1,from=-1,delta[4]={},steps=0;
  Kind kind=DRAW; // from for ROB and FLOWER paid all, -1 otherwise
};
// game.hpp defines: template<class F> Result play(uint32_t seed,F&& choose)
// choose(const View&) returns Action. Use the league.js seed, game starting from East.
