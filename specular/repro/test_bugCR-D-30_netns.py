"""Bring up loopback in the private network namespace, then exec the command."""
import fcntl, os, socket, struct, sys

s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
flags = struct.unpack('16sh14x', fcntl.ioctl(s, 0x8913, struct.pack('16sh14x', b'lo', 0)))[1]
fcntl.ioctl(s, 0x8914, struct.pack('16sh14x', b'lo', flags | 1))
s.close()
os.execvp(sys.argv[1], sys.argv[1:])
