# сборка: node-рисунки → 24 к/с по экспозиционному листу
import glob,re,subprocess,sys
d=sys.argv[1]; X=re.findall(r'\[(\d),(\d+),(\d+)\]',re.search(r'const X=(\[\[.*?\]\]);',open('cuts.js').read()).group(1))
F=sorted(glob.glob(d+'/*.jpg')); assert len(F)==len(X),(len(F),len(X))
with open(d+'/list.txt','w') as f:
    for p,(c,k,n) in zip(F,X):
        assert f'-c{c}-{k}.jpg' in p
        for _ in range(int(n)): f.write(f"file '{p.split('/')[-1]}'\nduration {1/24:.6f}\n")
N=sum(int(n) for *_,n in X); print(len(X),'рисунков',N,'кадров',round(N/24,2),'с')
