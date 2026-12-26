"""Loopback up, plus a dead-end interface `mc0` (192.0.2.2, no route out): Chrome then believes there is a network card."""
import fcntl, socket, struct
def attr(kind, data): return struct.pack("HH", 4 + len(data), kind) + data + b"\0" * (-len(data) % 4)
def request(kind, body):
    nl = socket.socket(socket.AF_NETLINK, socket.SOCK_RAW, 0)
    nl.send(struct.pack("IHHII", 16 + len(body), kind, 0x1 | 0x4 | 0x400 | 0x200, 1, 0) + body)  # REQUEST|ACK|CREATE|EXCL
    error = struct.unpack_from("i", nl.recv(4096), 16)[0]
    if error: raise OSError(-error, "netlink")
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
up = lambda name: fcntl.ioctl(s, 0x8914, struct.pack("16sh14x", name, 0x1 | 0x40))
up(b"lo")
for kind in (b"dummy", b"veth"):
    try:
        request(16, struct.pack("BxHiII", 0, 0, 0, 0, 0) + attr(3, b"mc0\0") + attr(18, attr(1, kind)))
        break
    except OSError:
        continue
address = struct.pack("16sH2x4s8x", b"mc0", socket.AF_INET, socket.inet_aton("192.0.2.2"))
fcntl.ioctl(s, 0x8916, address)
up(b"mc0")
if kind == b"veth": up(b"veth0")  # the other end: gives mc0 a carrier
