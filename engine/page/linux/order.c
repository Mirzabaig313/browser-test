// order PROGRAM SYMBOLS OUT SECONDS < what the program reads   Which functions run, in the order of their first call: a stop is written at the start of each.
// Only for order.py, which makes the list for the linker again.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ptrace.h>
#include <sys/user.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
typedef struct { uint64_t at; char* name; unsigned char was; int seen; } Sym;
static Sym* s; static size_t n;
static Sym* find(uint64_t a) { size_t l = 0, h = n; while (l < h) { size_t m = (l + h) / 2; if (s[m].at < a) l = m + 1; else h = m; } return l < n && s[l].at == a ? &s[l] : 0; }
int main(int c, char** v)
{
    FILE* f = fopen(v[2], "r"); char line[70000]; size_t room = 0;
    while (fgets(line, sizeof line, f)) { char* e; uint64_t a = strtoull(line, &e, 16); char* name = e + 3; name[strcspn(name, "\n")] = 0; if (n && s[n - 1].at == a) continue; if (n == room) s = realloc(s, (room = room ? room * 2 : 1 << 16) * sizeof *s); s[n++] = (Sym) { a, strdup(name), 0, 0 }; }
    fclose(f); pid_t p = fork();
    if (!p) { ptrace(PTRACE_TRACEME, 0, 0, 0); execl(v[1], v[1], "--page", (char*)0); _exit(9); }
    int st; waitpid(p, &st, 0); ptrace(PTRACE_SETOPTIONS, p, 0, PTRACE_O_TRACECLONE | PTRACE_O_EXITKILL);
    char path[64], full[4096]; realpath(v[1], full); snprintf(path, 64, "/proc/%d/maps", p); f = fopen(path, "r"); uint64_t base = 0; while (fgets(line, sizeof line, f)) if (strstr(line, full)) { base = strtoull(line, 0, 16); break; } fclose(f);
    snprintf(path, 64, "/proc/%d/mem", p); int m = open(path, O_RDWR); size_t set = 0;
    // Whole pieces, or it would take minutes.
    for (size_t i = 0; i < n;) { uint64_t from = s[i].at; static unsigned char b[1 << 20]; size_t j = i; while (j < n && s[j].at - from < sizeof b) j++; size_t len = s[j - 1].at - from + 1; if (pread(m, b, len, base + from) == (ssize_t)len) { for (size_t k = i; k < j; k++) { s[k].was = b[s[k].at - from]; b[s[k].at - from] = 0xcc; set++; } if (pwrite(m, b, len, base + from) != (ssize_t)len) perror("write"); } i = j; }
    fprintf(stderr, "stops: %zu of %zu, base %lx\n", set, n, base); FILE* o = fopen(v[3], "w"); size_t got = 0; time_t end = time(0) + atoi(v[4]);
    ptrace(PTRACE_CONT, p, 0, 0);
    signal(SIGALRM, SIG_IGN);
    while (time(0) < end) {
        pid_t t = waitpid(-1, &st, __WALL | WNOHANG); if (t == 0) { usleep(20); continue; } if (t < 0) break;
        if (WIFEXITED(st) || WIFSIGNALED(st)) { if (t == p) { fprintf(stderr, "it ended: %x\n", st); break; } continue; }
        int g = WSTOPSIG(st);
        if (g == SIGTRAP && !(st >> 16)) { struct user_regs_struct r; ptrace(PTRACE_GETREGS, t, 0, &r); Sym* x = find(r.rip - 1 - base); if (x) { if (!x->seen) { x->seen = 1; got++; fprintf(o, "%s\n", x->name); pwrite(m, &x->was, 1, base + x->at); } r.rip--; ptrace(PTRACE_SETREGS, t, 0, &r); g = 0; } }
        else if (g == SIGTRAP || g == SIGSTOP) g = 0;
        ptrace(PTRACE_CONT, t, 0, g);
    }
    fclose(o); fprintf(stderr, "functions that ran: %zu\n", got); kill(p, SIGKILL); return 0;
}
