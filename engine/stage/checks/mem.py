# Memory (footprint) of everything that the program with this number has started, without this helper itself.
import ctypes,os,struct,sys
lib=ctypes.CDLL("/usr/lib/libproc.dylib"); pids=(ctypes.c_int*2048)(); room=ctypes.create_string_buffer(512)
todo=[int(sys.argv[1])]; me=os.getpid(); total=n=0
while todo:
    k=lib.proc_listpids(6,todo.pop(),pids,ctypes.sizeof(pids))
    for p in [x for x in pids[:max(0,k)//4] if x and x!=me]:
        todo.append(p)
        if lib.proc_pid_rusage(p,2,room)==0: total+=struct.unpack_from("<Q",room,72)[0]; n+=1
print(total/1048576,n)
