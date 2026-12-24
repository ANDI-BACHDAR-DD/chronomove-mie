// Shortest ways on a grid of cells that other people's tracks crossed. CSR graph, Dijkstra with a length limit.
#include <stdlib.h>
#include <string.h>
#include <float.h>
typedef struct{float d;int n;}H;
static float*best;static int*prev,*touched;static int N;static H*heap;static int cap;
void init(int n){N=n;best=malloc(n*4);prev=malloc(n*4);touched=malloc(n*4);for(int i=0;i<n;i++)best[i]=FLT_MAX;cap=1<<16;heap=malloc(cap*sizeof(H));}
static int hs;
static void push(float d,int n){if(hs==cap){cap*=2;heap=realloc(heap,cap*sizeof(H));}int i=hs++;while(i){int p=(i-1)>>1;if(heap[p].d<=d)break;heap[i]=heap[p];i=p;}heap[i].d=d;heap[i].n=n;}
static H pop(){H t=heap[0],l=heap[--hs];int i=0;for(;;){int c=2*i+1;if(c>=hs)break;if(c+1<hs&&heap[c+1].d<heap[c].d)c++;if(heap[c].d>=l.d)break;heap[i]=heap[c];i=c;}heap[i]=l;return t;}
// returns number of nodes written to out (from b back to a), 0 if none within limit
int route(const int*ptr,const int*to,const float*cost,int a,int b,float limit,int*out,int max){
  int nt=0;hs=0;best[a]=0;prev[a]=-1;touched[nt++]=a;push(0,a);int ok=0;
  while(hs){H t=pop();if(t.d>best[t.n])continue;if(t.n==b){ok=1;break;}
    for(int e=ptr[t.n];e<ptr[t.n+1];e++){float d=t.d+cost[e];int m=to[e];if(d<best[m]&&d<=limit){if(best[m]==FLT_MAX)touched[nt++]=m;best[m]=d;prev[m]=t.n;push(d,m);}}}
  int k=0;if(ok)for(int n=b;n>=0&&k<max;n=prev[n])out[k++]=n;
  for(int i=0;i<nt;i++)best[touched[i]]=FLT_MAX;
  return k;}
