# 复跑阜阳麻将人机对战

[亿局结果与牌例](../../docs/100m/README.md) · [完整参数](../../docs/100m/config.txt) · [分组统计](../../docs/100m/results.json)

这是离线工具。手机和联机房间仍运行 `miniprogram/game.js` 与 `miniprogram/strategy.js`，不需要安装编译器。复跑使用 Linux 或 WSL、支持 C++20 和 OpenMP 的 g++ 及 Node.js 22。以下命令从仓库根目录运行。关闭浮点乘加融合，避免分数极接近时改变弃牌顺序。

## 先核对几局

```sh
out=$(mktemp -d)
g++ -std=c++20 -O3 -march=native -ffp-contract=off -fopenmp tools/native/league.cpp -o "$out/league"
tail -3 docs/100m/config.txt > "$out/final.txt"
"$out/league" "$out/final.txt" 1 10 | node tools/native/check.js
```

第三个参数为正数时，程序按每组指定的牌序数输出逐步轨迹，只使用一个线程。上例在两种换座方式下共重放 80 局。每步核对行动座位、动作、所选牌、杠后、余牌数、本家 34 种牌的持有量和未见量，最后核对胡家、胡法和四家得分。出现差异时会报告第一处不同。

## 复跑完整组

```sh
head -1 docs/100m/config.txt > "$out/sample.txt"
"$out/league" "$out/sample.txt" 4 0 > "$out/sample.batch"
node tools/native/verify.js "$out/sample"
```

第三个参数为 0 时统计整组，第二个参数为线程数。上例只跑首组 2 万局。可换成 `"$out/final.txt"` 和对应的 `.batch` 文件跑最后 1,200 万局。若要复现全部 1 亿局及另行拟合的 100 万局，可接着运行下列命令，根据机器负载调整线程数。拟合器默认使用 16 个线程。

```sh
g++ -std=c++20 -O3 -march=native -ffp-contract=off -fopenmp tools/native/fit.cpp -o "$out/fit"
"$out/fit" > "$out/fit.json"
cp docs/100m/config.txt "$out/all.txt"
"$out/league" "$out/all.txt" 8 0 > "$out/all.batch"
node tools/native/verify.js "$out/all" "$out/fit.json"
```

## 统计口径

- 每行依次是组名、起始种子、对战局数、换座方式、对照参数、候选参数。参数是紧凑的单层 JSON，值为数字或布尔值。0 表示两套策略各控制两个对坐座位，换座两次覆盖四个座位。1 表示一家候选对三家对照，候选轮流坐四个位置。没有共享手牌或合作决策。
- 每个种子用与 `tools/league.js` 相同的发牌器，两粒骰子切牌，东家首庄，从发牌一直打到胡牌或荒庄。换座只交换策略，开局牌序保持相同。各局独立，不模拟多局连庄或真人习惯变化。
- `winPP` 是每座胡牌率差（百分点），`points100` 是每座每百局净分差。每组输出点估计和近似 95% 置信区间上下限。先对同一种子的全部换座局求每座差，再用种子间样本标准差除以种子数平方根计算标准误。区间使用 1.96 倍标准误。对战双方净分正负相抵，所以分差和单方净得分是两个指标。
- 每批最多 500 个种子。批次完成顺序随线程调度变化，`report.js` 排序后校验种子连续、对战局数、荒庄、座位数、分差及零和结算。`verify.js` 再逐组比较存档。若已有原始分批文件，可用 `node tools/native/collect.js 原始目录 新输出目录`，输入文件包括 m01 到 m11 各自的 .txt 和 .batch 及 fit.json。
- `fit.cpp` 只记录出牌后还持有的对子，排除本次打出的同种牌。按余牌 0–20、21–41、42–62、63 以上以及同牌未见 1 或 2 张分层，再分数牌 1 至 9 和字牌。每桶保存观测次数、到下次行动出现该牌可碰选项的次数、同牌未见数除以全部未见数再乘一百万取整的累加值。用前两者算碰牌机会率。用命中次数乘一百万除以第三项，得到相对均匀摸牌假设的权重。把该权重和固定权重混合，混合比例由对战选择。
