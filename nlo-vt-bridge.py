#!/usr/bin/env python3
"""
NLO VT Bridge - lets Claude (through NLO Connect) check Virtual Tech setups and make the corrections Dr. A approves,
without anyone at the lab PC.

Amir, 14 Dec 2026: "I want it to be easy, smooth ... I'll tell you, hey, I check this setup and then get an answer ...
your setup is ready. Here's a summary of it, and I can check it and then either approve it or make" changes.

What it does, on the lab PC, as the Laboratory user:
  - Every minute it looks at Virtual Tech's cases (C:\\NLO\\nlo-virtualtech\\cases). When a case's plan files change and
    settle, it runs Virtual Tech's own checker (tools\\checkcorrect.py check <case> --json) and sends the result to NLO
    Connect, sealed so only NLO Connect can open it. Patients are first name and last initial; no scans or STLs ever
    leave this PC (only the checker's numbers and the case's settings - and, since 1.3, a picture when Claude asks for one).
  - Every 20 seconds it looks for a change Dr. A approved in Claude (NLO Connect queues it, sealed to this PC's own key).
    It runs it with checkcorrect.py's own commands - each correction backs up the case first and saves through the
    running app, as the plan screen's hand move does - checks the case again and sends back what happened.
    It only ever runs: correct <case> move|reset|limit-intrusion ... --yes, and undo <case> --yes. Never Export, models,
    plan re-runs, scans, segmentation or axes.
  - Pictures (1.3, 16 Dec 2026 - Dr. A said yes to "tooth-model snapshots (no name, no face)" so Claude can see a bad split
    or trim line): when Claude asks to look at a case (op "look"), it runs Virtual Tech's own tools\\snapshot.py - a picture of
    the plan's teeth alone, drawn from the plan's file: no name, no face, no file path in it - and sends that JPEG back sealed,
    like every other answer. It changes nothing. One to three pictures a request, 300 KB each at most. Never the scans,
    the patient's photo or a screenshot.

It signs in with the lab PC's NLO Cases login (the one NLO Lab Bridge already uses; or a setup code from NLO Cases ->
Team & security -> Lab PC). That login can only write its own sealed reports and read the sealed changes queued for it.

Set up once, signed in as the Laboratory user, in PowerShell:
    python nlo-vt-bridge.py --install
Other switches: --selftest (checks the encryption and the checker here, sends nothing), --dryrun (shows what it would
send), --once (one pass, then stop), --stop (stops the running one), --uninstall.
Python 3.8+ standard library only; nothing to install.

Second eye (v1.2, 16 Dec 2026): right after the checker it runs nlo_vt_second_eye.py (kept next to this file) on the
checker's numbers - Class II / anchorage, tooth shape and segmentation, refinement teeth the goals don't name, goals not
done, and Dr. A's other limits - and sends its findings with the checker's. A rule with no numbers to work on says "not
checked", never clean. Its limits are settings he changes from Claude (a queued "second-eye" change), kept in this
folder in second-eye.json; it never writes in the case's folder.
"""
import argparse, base64, ctypes, gzip, hashlib, hmac, json, os, re, secrets, shutil, subprocess, sys, time, traceback
import urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try: import nlo_vt_second_eye as SE
except Exception as _e: SE = None; SE_ERR = str(_e)
else: SE_ERR = ''

VER = '1.3'
PROJECT = 'nlo-cases'
REFERER = 'https://amooloo.github.io/nlo-apps/nlo-cases.html'
POLL_S = 20             # how often it looks for approved changes
SCAN_S = 60             # how often it looks at the cases' files
BEAT_S = 300            # check-in with NLO Connect
SETTLE_S = 20           # a case's files must be unchanged this long before it is checked (Virtual Tech may be saving)
MAX_CHECKS_PER_PASS = 4
REQ_MAX_AGE_S = 2 * 86400   # an approved change not picked up within two days is not run
IS_WIN = os.name == 'nt'
TEST_PLAIN = os.environ.get('NLO_VT_TEST_PLAIN') == '1'

def appdir_default():
    base = os.environ.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), '.local')
    return os.path.join(base, 'NLO VT Bridge')

# ====================================================================== crypto (no dependencies)
# The same sealing as NLO Cases' Crypto.sealTo and NLO Connect's lib.mjs: ECDH P-256 with a fresh key, HKDF-SHA256
# (32 zero bytes of salt, `info`), AES-256-GCM (12-byte nonce, `info` as the additional data).

def _xt(a): return ((a << 1) ^ 0x1B) & 0xFF if a & 0x80 else a << 1
def _gen_sbox():
    sbox = [0] * 256; p = q = 1
    while True:
        p = p ^ ((p << 1) & 0xFF) ^ (0x1B if p & 0x80 else 0)
        q ^= (q << 1) & 0xFF; q ^= (q << 2) & 0xFF; q ^= (q << 4) & 0xFF
        if q & 0x80: q ^= 0x09
        r = lambda v, s: ((v << s) | (v >> (8 - s))) & 0xFF
        sbox[p] = q ^ r(q, 1) ^ r(q, 2) ^ r(q, 3) ^ r(q, 4) ^ 0x63
        if p == 1: break
    sbox[0] = 0x63
    return sbox
SBOX = _gen_sbox()
TE0 = []
for _x in range(256):
    _s = SBOX[_x]; _s2 = _xt(_s); _s3 = _s2 ^ _s
    TE0.append((_s2 << 24) | (_s << 16) | (_s << 8) | _s3)
def _ror(w, n): return ((w >> n) | (w << (32 - n))) & 0xFFFFFFFF
TE1 = [_ror(w, 8) for w in TE0]; TE2 = [_ror(w, 16) for w in TE0]; TE3 = [_ror(w, 24) for w in TE0]

def aes_expand(key):
    if len(key) != 32: raise ValueError('AES-256 key must be 32 bytes')
    w = [int.from_bytes(key[4 * i:4 * i + 4], 'big') for i in range(8)]
    rc = 1
    for i in range(8, 60):
        t = w[i - 1]
        if i % 8 == 0:
            t = ((t << 8) | (t >> 24)) & 0xFFFFFFFF
            t = (SBOX[t >> 24] << 24) | (SBOX[(t >> 16) & 255] << 16) | (SBOX[(t >> 8) & 255] << 8) | SBOX[t & 255]
            t ^= rc << 24; rc = _xt(rc)
        elif i % 8 == 4:
            t = (SBOX[t >> 24] << 24) | (SBOX[(t >> 16) & 255] << 16) | (SBOX[(t >> 8) & 255] << 8) | SBOX[t & 255]
        w.append(w[i - 8] ^ t)
    return w

def aes_block(rk, blk):
    s0, s1, s2, s3 = (int.from_bytes(blk[4 * i:4 * i + 4], 'big') ^ rk[i] for i in range(4))
    k = 4
    for _ in range(13):
        t0 = TE0[s0 >> 24] ^ TE1[(s1 >> 16) & 255] ^ TE2[(s2 >> 8) & 255] ^ TE3[s3 & 255] ^ rk[k]
        t1 = TE0[s1 >> 24] ^ TE1[(s2 >> 16) & 255] ^ TE2[(s3 >> 8) & 255] ^ TE3[s0 & 255] ^ rk[k + 1]
        t2 = TE0[s2 >> 24] ^ TE1[(s3 >> 16) & 255] ^ TE2[(s0 >> 8) & 255] ^ TE3[s1 & 255] ^ rk[k + 2]
        t3 = TE0[s3 >> 24] ^ TE1[(s0 >> 16) & 255] ^ TE2[(s1 >> 8) & 255] ^ TE3[s2 & 255] ^ rk[k + 3]
        s0, s1, s2, s3 = t0, t1, t2, t3; k += 4
    S = SBOX
    out = []
    for a, b, c, d, r in ((s0, s1, s2, s3, rk[k]), (s1, s2, s3, s0, rk[k + 1]), (s2, s3, s0, s1, rk[k + 2]), (s3, s0, s1, s2, rk[k + 3])):
        out.append(((S[a >> 24] << 24) | (S[(b >> 16) & 255] << 16) | (S[(c >> 8) & 255] << 8) | S[d & 255]) ^ r)
    return b''.join(x.to_bytes(4, 'big') for x in out)

_R = 0xE1 << 120
def _gmul(x, y):
    z = 0; v = y
    for i in range(127, -1, -1):
        if (x >> i) & 1: z ^= v
        v = (v >> 1) ^ _R if v & 1 else v >> 1
    return z
def _ghash(h, aad, ct):
    def blocks(b):
        for o in range(0, len(b), 16):
            yield int.from_bytes(b[o:o + 16].ljust(16, b'\0'), 'big')
    y = 0
    for blk in blocks(aad): y = _gmul(y ^ blk, h)
    for blk in blocks(ct): y = _gmul(y ^ blk, h)
    y = _gmul(y ^ (((len(aad) * 8) << 64) | (len(ct) * 8)), h)
    return y
def _ctr(rk, iv, data):
    out = bytearray(len(data)); n = 1
    for o in range(0, len(data), 16):
        n += 1
        ks = aes_block(rk, iv + n.to_bytes(4, 'big'))
        chunk = data[o:o + 16]
        for i in range(len(chunk)): out[o + i] = chunk[i] ^ ks[i]
    return bytes(out)
def gcm_encrypt(key, iv, plain, aad):
    if len(iv) != 12: raise ValueError('GCM nonce must be 12 bytes')
    rk = aes_expand(key); h = int.from_bytes(aes_block(rk, b'\0' * 16), 'big')
    ct = _ctr(rk, iv, plain)
    s = _ghash(h, aad, ct)
    tag = (s ^ int.from_bytes(aes_block(rk, iv + b'\0\0\0\1'), 'big')).to_bytes(16, 'big')
    return ct + tag
def gcm_decrypt(key, iv, data, aad):
    if len(iv) != 12 or len(data) < 16: raise ValueError('bad sealed data')
    rk = aes_expand(key); h = int.from_bytes(aes_block(rk, b'\0' * 16), 'big')
    ct, tag = data[:-16], data[-16:]
    s = _ghash(h, aad, ct)
    want = (s ^ int.from_bytes(aes_block(rk, iv + b'\0\0\0\1'), 'big')).to_bytes(16, 'big')
    if not hmac.compare_digest(want, tag): raise ValueError('sealed data did not check out')
    return _ctr(rk, iv, ct)

# --- P-256
P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff
N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551
B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b
GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296
GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5
def _on_curve(x, y): return 0 <= x < P and 0 <= y < P and (y * y - (x * x * x - 3 * x + B)) % P == 0
def _jdbl(p):
    X, Y, Z = p
    if Y == 0 or Z == 0: return (0, 1, 0)
    d = (3 * (X - Z * Z) * (X + Z * Z)) % P
    S = (4 * X * Y * Y) % P
    X3 = (d * d - 2 * S) % P
    Y3 = (d * (S - X3) - 8 * pow(Y, 4, P)) % P
    Z3 = (2 * Y * Z) % P
    return (X3, Y3, Z3)
def _jadd(p, q):
    if p[2] == 0: return q
    if q[2] == 0: return p
    X1, Y1, Z1 = p; X2, Y2, Z2 = q
    Z1s = Z1 * Z1 % P; Z2s = Z2 * Z2 % P
    U1 = X1 * Z2s % P; U2 = X2 * Z1s % P
    S1 = Y1 * Z2s * Z2 % P; S2 = Y2 * Z1s * Z1 % P
    if U1 == U2:
        return _jdbl(p) if S1 == S2 else (0, 1, 0)
    H = (U2 - U1) % P; R = (S2 - S1) % P
    H2 = H * H % P; H3 = H2 * H % P
    X3 = (R * R - H3 - 2 * U1 * H2) % P
    Y3 = (R * (U1 * H2 - X3) - S1 * H3) % P
    Z3 = H * Z1 * Z2 % P
    return (X3, Y3, Z3)
def _mul(k, x, y):
    r = (0, 1, 0); q = (x, y, 1)
    for bit in bin(k)[2:]:
        r = _jdbl(r)
        if bit == '1': r = _jadd(r, q)
    if r[2] == 0: raise ValueError('point at infinity')
    zi = pow(r[2], P - 2, P)
    return (r[0] * zi * zi % P, r[1] * zi * zi * zi % P)
def b64u(b): return base64.urlsafe_b64encode(b).rstrip(b'=').decode()
def unb64u(s): s = str(s); return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))
def new_keypair():
    d = secrets.randbelow(N - 1) + 1
    x, y = _mul(d, GX, GY)
    return {'kty': 'EC', 'crv': 'P-256', 'x': b64u(x.to_bytes(32, 'big')), 'y': b64u(y.to_bytes(32, 'big')), 'd': b64u(d.to_bytes(32, 'big'))}
def pub_of(k): return {'kty': 'EC', 'crv': 'P-256', 'x': k['x'], 'y': k['y']}
def _shared(d, pub):
    x = int.from_bytes(unb64u(pub['x']), 'big'); y = int.from_bytes(unb64u(pub['y']), 'big')
    if not _on_curve(x, y): raise ValueError('not a P-256 key')
    return _mul(d, x, y)[0].to_bytes(32, 'big')
def _box_key(shared, info):
    prk = hmac.new(b'\0' * 32, shared, hashlib.sha256).digest()
    return hmac.new(prk, info + b'\x01', hashlib.sha256).digest()
def seal_to(pub, data, info):
    eph = new_keypair(); infob = info.encode()
    key = _box_key(_shared(int.from_bytes(unb64u(eph['d']), 'big'), pub), infob)
    iv = secrets.token_bytes(12)
    ct = gcm_encrypt(key, iv, data, infob)
    return {'epk': pub_of(eph), 'iv': base64.b64encode(iv).decode(), 'ct': base64.b64encode(ct).decode()}
def open_from(priv, box, info):
    infob = info.encode()
    key = _box_key(_shared(int.from_bytes(unb64u(priv['d']), 'big'), box['epk']), infob)
    return gcm_decrypt(key, base64.b64decode(box['iv']), base64.b64decode(box['ct']), infob)

def selftest_crypto():
    # McGrew-Viega GCM test case 16 (AES-256, 96-bit nonce, additional data) and 13 (empty)
    k = bytes.fromhex('feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308')
    iv = bytes.fromhex('cafebabefacedbaddecaf888')
    pt = bytes.fromhex('d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39')
    aad = bytes.fromhex('feedfacedeadbeeffeedfacedeadbeefabaddad2')
    want = '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662' + '76fc6ece0f4e1768cddf8853bb2d551b'
    if gcm_encrypt(k, iv, pt, aad).hex() != want: raise RuntimeError('AES-GCM test vector failed on this PC')
    if gcm_decrypt(k, iv, bytes.fromhex(want), aad) != pt: raise RuntimeError('AES-GCM decrypt test failed on this PC')
    if gcm_encrypt(bytes(32), bytes(12), b'', b'').hex() != '530f8afbc74536b9a963b4f1c4cb738b': raise RuntimeError('AES-GCM empty-message test failed')
    # ECDH: k*G for a known scalar (RFC 6979 A.2.5 key)
    d = 0xC9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721
    x, y = _mul(d, GX, GY)
    if x != 0x60FED4BA255A9D31C961EB74C6356D68C049B8923B61FA6CE669622E60F29FB6 or y != 0x7903FE1008B8BC99A41AE9E95628BC64F2F1B20C2D7E9F5177A3C294D4462299:
        raise RuntimeError('P-256 test failed on this PC')
    me = new_keypair(); box = seal_to(pub_of(me), b'hello', 'vt:test')
    if open_from(me, box, 'vt:test') != b'hello': raise RuntimeError('sealing round trip failed on this PC')
    try: open_from(me, box, 'vt:other'); raise RuntimeError('sealing did not bind its label')
    except ValueError: pass

# ====================================================================== secrets at rest (Windows' own per-user encryption)
class _Blob(ctypes.Structure):
    _fields_ = [('cbData', ctypes.c_uint32), ('pbData', ctypes.POINTER(ctypes.c_char))]
def _dpapi(data, protect):
    if not IS_WIN: raise RuntimeError('Windows only')
    c32 = ctypes.windll.crypt32; k32 = ctypes.windll.kernel32
    buf = ctypes.create_string_buffer(data, len(data))
    src = _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))); dst = _Blob()
    fn = c32.CryptProtectData if protect else c32.CryptUnprotectData
    ok = fn(ctypes.byref(src), None, None, None, None, 0x1, ctypes.byref(dst))   # CRYPTPROTECT_UI_FORBIDDEN
    if not ok: raise RuntimeError('Windows could not ' + ('protect' if protect else 'open') + ' the saved settings (another Windows user?)')
    try: return ctypes.string_at(dst.pbData, dst.cbData)
    finally: k32.LocalFree(dst.pbData)
def save_secret(path, obj):
    raw = json.dumps(obj).encode()
    text = 'PLAIN:' + raw.decode() if TEST_PLAIN else 'DPAPI:' + base64.b64encode(_dpapi(raw, True)).decode()
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f: f.write(text)
    os.replace(tmp, path)
def load_secret(path):
    with open(path, encoding='utf-8') as f: text = f.read().strip()
    if text.startswith('PLAIN:'):
        if not TEST_PLAIN: raise RuntimeError('The saved settings are not encrypted - run --install again')
        return json.loads(text[6:])
    if text.startswith('DPAPI:'): return json.loads(_dpapi(base64.b64decode(text[6:]), False).decode())
    raise RuntimeError('The saved settings could not be read - run --install again')

def lab_bridge_login():
    """The lab PC's NLO Cases login, as NLO Lab Bridge saved it (PowerShell ConvertFrom-SecureString: Windows DPAPI for this
    user, hex, of the UTF-16 text). None if NLO Lab Bridge isn't set up for this Windows user."""
    base = os.environ.get('LOCALAPPDATA') or ''
    path = os.path.join(base, 'NLO Lab Bridge', 'config.dat')
    if not base or not os.path.exists(path): return None
    with open(path, encoding='utf-8-sig') as f: raw = f.read().strip()
    if raw.startswith('PLAIN:'): return json.loads(raw[6:]) if TEST_PLAIN else None
    if not IS_WIN: return None
    txt = _dpapi(bytes.fromhex(raw), False).decode('utf-16-le')
    return json.loads(txt)

def read_setup_code(s):
    s = re.sub(r'\s', '', s or '')
    if not s.startswith('NLOLAB1.'): raise RuntimeError('That is not an NLO Cases lab PC setup code (it starts with NLOLAB1.)')
    j = json.loads(unb64u(s[8:]).decode())
    for k in ('p', 'k', 'e', 'w'):
        if not j.get(k): raise RuntimeError('The setup code is incomplete - copy it again from NLO Cases')
    return check_login(j)
def check_login(j):
    if str(j.get('p')) != PROJECT: raise RuntimeError("That login is for another project, not this office's NLO Cases")
    for k in ('ab', 'tb', 'fb'):
        if j.get(k) and not re.match(r'^http://(127\.0\.0\.1|localhost)(:\d+)?/', str(j[k])): raise RuntimeError('That login points somewhere other than NLO Cases')
    if not re.match(r'^labbot\.[a-z0-9]+@', str(j.get('e', ''))): raise RuntimeError('That is not the lab PC login - make one in NLO Cases (Team & security -> Lab PC)')
    return {k: j[k] for k in ('p', 'k', 'e', 'w', 'ab', 'tb', 'fb') if j.get(k)}

# ====================================================================== NLO Cases' Firebase over HTTPS, as the lab PC's login
class Fire:
    def __init__(self, login):
        self.login = login; self.tok = ''; self.ref = ''; self.until = 0
        self.auth = login.get('ab') or 'https://identitytoolkit.googleapis.com/v1'
        self.token_url = login.get('tb') or 'https://securetoken.googleapis.com/v1'
        self.fs = login.get('fb') or 'https://firestore.googleapis.com/v1'
        self.root = 'projects/%s/databases/(default)/documents' % login['p']
    def _call(self, method, url, body=None, tok=None, form=False):
        h = {'Referer': REFERER}
        data = None
        if body is not None:
            if form: data = urllib.parse.urlencode(body).encode(); h['Content-Type'] = 'application/x-www-form-urlencoded'
            else: data = json.dumps(body).encode(); h['Content-Type'] = 'application/json; charset=utf-8'
        if tok: h['Authorization'] = 'Bearer ' + tok
        req = urllib.request.Request(url, data=data, headers=h, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                t = r.read(); return json.loads(t) if t else {}
        except urllib.error.HTTPError as e:
            det = ''
            try: det = e.read().decode('utf-8', 'replace')[:300]
            except Exception: pass
            err = RuntimeError('HTTP %d %s' % (e.code, det)); err.code = e.code; raise err
    def token(self):
        if self.tok and time.time() < self.until: return self.tok
        k = urllib.parse.quote(self.login['k'])
        if self.ref:
            try:
                r = self._call('POST', self.token_url + '/token?key=' + k, {'grant_type': 'refresh_token', 'refresh_token': self.ref}, form=True)
                self.tok, self.ref, self.until = r['id_token'], r['refresh_token'], time.time() + int(r['expires_in']) - 300
                return self.tok
            except Exception: pass
        try:
            r = self._call('POST', self.auth + '/accounts:signInWithPassword?key=' + k, {'email': self.login['e'], 'password': self.login['w'], 'returnSecureToken': True})
        except Exception as e:
            raise RuntimeError('NLO Cases sign-in failed - if the lab PC was turned off in NLO Cases, make a new setup code there (Team & security -> Lab PC) and run --install again. (%s)' % e)
        self.tok, self.ref, self.until = r['idToken'], r['refreshToken'], time.time() + int(r['expiresIn']) - 300
        return self.tok
    def _authed(self, method, url, body=None):
        try: return self._call(method, url, body, self.token())
        except RuntimeError as e:
            if getattr(e, 'code', 0) in (401, 403) and self.tok:
                self.tok = ''; self.until = 0
                return self._call(method, url, body, self.token())
            raise
    def get(self, path):
        try: return self._authed('GET', self.fs + '/' + self.root + '/' + path)
        except RuntimeError as e:
            if getattr(e, 'code', 0) == 404: return None
            raise
    def list(self, col, size=50):
        j = self._authed('GET', self.fs + '/' + self.root + '/' + col + '?pageSize=%d' % size)
        return j.get('documents', []) if j else []
    def commit(self, writes):
        return self._authed('POST', self.fs + '/' + self.root + ':commit', {'writes': writes})
    def name(self, path): return self.root + '/' + path

def fv(x):
    if isinstance(x, bool): return {'booleanValue': x}
    if isinstance(x, int): return {'integerValue': str(x)}
    if isinstance(x, float): return {'doubleValue': x}
    if isinstance(x, str): return {'stringValue': x}
    if isinstance(x, dict): return {'mapValue': {'fields': {k: fv(v) for k, v in x.items()}}}
    if isinstance(x, list): return {'arrayValue': {'values': [fv(v) for v in x]}}
    return {'nullValue': None}
def unfv(v):
    if not isinstance(v, dict): return None
    for k in ('stringValue', 'booleanValue', 'doubleValue'):
        if k in v: return v[k]
    if 'integerValue' in v: return int(v['integerValue'])
    if 'timestampValue' in v: return v['timestampValue']
    if 'mapValue' in v: return {k: unfv(x) for k, x in (v['mapValue'].get('fields') or {}).items()}
    if 'arrayValue' in v: return [unfv(x) for x in (v['arrayValue'].get('values') or [])]
    return None
def unfields(doc): return {k: unfv(v) for k, v in (doc.get('fields') or {}).items()}

# ====================================================================== Virtual Tech's cases (read only, except the checker's own corrections)
DATE_RE = re.compile(r'^\d{8}$')
DROP_KEYS = re.compile(r'(dob|birth|phone|e-?mail|address|street|zip|chart|mrn|ssn|social|insurance|guardian|parent|photo|image|scan|stl|path|file|dir)', re.I)

def short_name(folder):
    """emmanuel-rodriguez-20261214-1 -> ('Emmanuel R.', 'emmanuel', ['rodriguez'])"""
    parts = [p for p in re.split(r'[-_ ]+', folder) if p]
    words = []
    for p in parts:
        if DATE_RE.match(p) or p.isdigit(): break
        words.append(p)
    if not words: return ('Case', '', [])
    first = words[0]; last = words[1:]
    label = first[:1].upper() + first[1:].lower() + ((' ' + last[-1][:1].upper() + '.') if last else '')
    return (label, first, last)

class Scrubber:
    def __init__(self, folder, key):
        self.folder = folder; self.key = key
        _, self.first, self.last = short_name(folder)
        self.subs = [(re.compile(re.escape(folder), re.I), key)]
        for w in self.last:
            if len(w) >= 2: self.subs.append((re.compile(r'\b' + re.escape(w) + r'\b', re.I), w[:1].upper() + '.'))
    def s(self, text, cap=400):
        text = str(text)
        for rx, rep in self.subs: text = rx.sub(rep, text)
        text = re.sub(r'[A-Za-z]:\\[^\s"\']+', '(file)', text)   # no Windows paths
        return text if len(text) <= cap else text[:cap] + '...'
    def tree(self, x, depth=0, cap=400):
        if depth > 12: return None
        if isinstance(x, dict):
            out = {}
            for k, v in list(x.items())[:400]:
                k2 = self.s(k, 80)
                if DROP_KEYS.search(str(k)) and not isinstance(v, (int, float, bool)): continue
                out[k2] = self.tree(v, depth + 1, cap)
            return out
        if isinstance(x, list): return [self.tree(v, depth + 1, cap) for v in x[:300]]
        if isinstance(x, str): return self.s(x, cap)
        return x

class VT:
    def __init__(self, root):
        self.root = root; self.cases_dir = os.path.join(root, 'cases'); self.tool = os.path.join(root, 'tools', 'checkcorrect.py')
        self.snap = os.path.join(root, 'tools', 'snapshot.py')   # (pictures of the plan's teeth alone, 1.3)
        self.py = python_console()
    def ok(self): return os.path.isdir(self.cases_dir) and os.path.isfile(self.tool)
    def folders(self):
        out = []
        for name in sorted(os.listdir(self.cases_dir)):
            p = os.path.join(self.cases_dir, name)
            if name.startswith(('.', '_')) or not os.path.isdir(p) or not os.path.isfile(os.path.join(p, 'case.json')): continue
            cj = read_json(os.path.join(p, 'case.json')) or {}
            if is_deleted(cj): continue
            out.append(name)
        return out
    def sig(self, folder):
        """newest change among the case's own .json files (its settings, plan, hand moves, models request) - not the scans"""
        p = os.path.join(self.cases_dir, folder); newest = 0.0; n = 0
        for dirpath, dirnames, files in os.walk(p):
            depth = dirpath[len(p):].count(os.sep)
            if depth >= 2: dirnames[:] = []
            dirnames[:] = [d for d in dirnames if not d.startswith(('.', '_')) and d.lower() not in ('scans', 'stl', 'stls', 'meshes', 'mesh', 'photos', 'export', 'exports')]
            for f in files:
                if f.lower().endswith('.json'):
                    try: m = os.path.getmtime(os.path.join(dirpath, f)); newest = max(newest, m); n += 1
                    except OSError: pass
        return newest, n
    def run(self, args, timeout=900, script=None):
        flags = 0x08000000 if IS_WIN else 0   # CREATE_NO_WINDOW
        env = dict(os.environ, PYTHONIOENCODING='utf-8', PYTHONUTF8='1')
        tool = script or self.tool; name = os.path.basename(tool)      # (only ever checkcorrect.py, or snapshot.py for a picture)
        try:
            r = subprocess.run([self.py, tool] + args, cwd=self.root, capture_output=True, timeout=timeout, creationflags=flags, env=env)
            return r.returncode, r.stdout.decode('utf-8', 'replace'), r.stderr.decode('utf-8', 'replace')
        except subprocess.TimeoutExpired: return 124, '', '%s took longer than %d s' % (name, timeout)
        except Exception as e: return 125, '', 'could not run %s: %s' % (name, e)
    def check(self, folder):
        code, out, err = self.run(['check', folder, '--json'], timeout=600)
        js = None
        if out.strip():
            try: js = json.loads(out)
            except ValueError:
                i = out.find('{')
                try: js = json.loads(out[i:]) if i >= 0 else None
                except ValueError: js = None
        text = ''
        if js is None:   # (no --json support: fall back to its own words)
            code, text, err2 = self.run(['check', folder], timeout=600); err = err or err2
        return {'code': code, 'json': js, 'text': text, 'err': err[-3000:]}
    def case_info(self, folder):
        cj = read_json(os.path.join(self.cases_dir, folder, 'case.json')) or {}
        return cj

def read_json(p):
    try:
        with open(p, encoding='utf-8-sig') as f: return json.load(f)
    except Exception: return None
def is_deleted(cj):
    if not isinstance(cj, dict): return False
    for k in ('deleted', 'isDeleted', 'trashed', 'removed', 'archived'):
        if cj.get(k) in (True, 1, 'true', 'yes'): return True
    st = str(cj.get('status', '')).lower()
    return st in ('deleted', 'trashed', 'removed')
def python_console():
    exe = sys.executable or 'python'
    if IS_WIN and os.path.basename(exe).lower() == 'pythonw.exe':
        c = os.path.join(os.path.dirname(exe), 'python.exe')
        if os.path.exists(c): return c
    return exe

TOOTH_RE = re.compile(r'^[UL][LR][1-8]$')
FIELD_RE = re.compile(r'^[a-z][a-z_-]{0,23}$')
def op_args(folder, op):
    """an approved change -> checkcorrect.py's own command line (only these; anything else is refused)"""
    kind = op.get('op')
    if kind == 'undo': return ['undo', folder, '--yes']
    tooth = str(op.get('tooth', '')).upper()
    if not TOOTH_RE.match(tooth): raise ValueError('tooth "%s" is not like LL1 or UR6' % op.get('tooth'))
    if kind == 'move':
        st = op.get('set') or {}
        if not isinstance(st, dict) or not st or len(st) > 8: raise ValueError('a move needs one to eight amounts')
        kv = []
        for k, v in st.items():
            if not FIELD_RE.match(str(k)): raise ValueError('"%s" is not a movement name' % k)
            if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or abs(v) > 45: raise ValueError('%s must be a number from -45 to 45' % k)
            kv.append('%s=%s' % (k, ('%.3f' % v).rstrip('0').rstrip('.') if isinstance(v, float) else v))
        return ['correct', folder, 'move', tooth] + kv + ['--yes']
    if kind == 'reset': return ['correct', folder, 'reset', tooth, '--yes']
    if kind == 'limit-intrusion':
        mm = op.get('mm')
        if isinstance(mm, bool) or not isinstance(mm, (int, float)) or not (0 <= mm <= 10): raise ValueError('limit-intrusion needs mm from 0 to 10')
        return ['correct', folder, 'limit-intrusion', tooth, ('%.3f' % mm).rstrip('0').rstrip('.')] + ['--yes']
    raise ValueError('"%s" is not a change this bridge makes' % kind)

# --- a picture Claude asked for (1.3): Virtual Tech's own tools\\snapshot.py - the plan's teeth alone, nothing changed
LOOK_ARCH = ('upper', 'lower'); LOOK_VIEW = ('occlusal', 'front', 'right', 'left', 'tooth')
LOOK_MAX = 3; LOOK_MAX_BYTES = 300 * 1024
def tooth_number(name):
    """LL5 -> 20 (the universal number snapshot.py takes)"""
    n = int(name[2]); return {'UR': 9 - n, 'UL': 8 + n, 'LL': 25 - n, 'LR': 24 + n}[name[:2]]
def look_args(folder, op, out):
    """a picture request -> snapshot.py's own command line (only this; anything else is refused)"""
    arch, view, teeth = op.get('arch'), op.get('view'), op.get('teeth') or []
    if arch not in LOOK_ARCH: raise ValueError('arch is upper or lower')
    if view not in LOOK_VIEW: raise ValueError('view is one of ' + ', '.join(LOOK_VIEW))
    if not isinstance(teeth, list) or len(teeth) > 6: raise ValueError('at most six teeth to mark')
    nums = []
    for t in teeth:
        t = str(t).upper()
        if not TOOTH_RE.match(t): raise ValueError('tooth "%s" is not like LL1 or UR6' % t)
        if (t[0] == 'U') != (arch == 'upper'): raise ValueError('%s is not in the %s arch' % (t, arch))
        nums.append(tooth_number(t))
    if view == 'tooth' and not nums: raise ValueError('the tooth view needs the tooth or teeth to show')
    return [folder, arch, view, out] + (['--teeth', ','.join(str(n) for n in nums)] if nums else [])

# ====================================================================== the bridge
def now_ms(): return int(time.time() * 1000)
def iso(t=None): return datetime.fromtimestamp(t if t is not None else time.time(), timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

class Bridge:
    def __init__(self, appdir, vtroot, log=print):
        self.appdir = appdir; self.vt = VT(vtroot); self.log = log
        self.cfg_file = os.path.join(appdir, 'config.dat'); self.state_file = os.path.join(appdir, 'state.json')
        self.cfg = None; self.fire = None; self.rpt = None; self.rpt_at = 0
        self.state = self.load_state(); self.pending = {}   # folder -> (sig, first seen with that sig)
        self.last_err = ''
    # --- settings and state
    def load_cfg(self):
        self.cfg = load_secret(self.cfg_file)
        login = self.cfg.get('login')
        try:
            lb = lab_bridge_login()
            if lb: login = check_login(lb)   # (NLO Lab Bridge's newest setup code wins)
        except Exception: pass
        if not login: raise RuntimeError('No NLO Cases login - run --install again')
        self.fire = Fire(login)
    def load_state(self):
        st = read_json(self.state_file) or {}
        st.setdefault('cases', {}); st.setdefault('done', []); st.setdefault('started', {}); st.setdefault('kid', '')
        ver = run_ver()
        if st.get('ver') != ver:   # (a new bridge or second eye: check every case again, not only the ones whose plan changes)
            for c in st['cases'].values(): c['sig'] = 0
            st['ver'] = ver
        return st
    def save_state(self):
        tmp = self.state_file + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f: json.dump(self.state, f)
        os.replace(tmp, self.state_file)
    def key_of(self, folder): return 'v' + hashlib.sha256((self.cfg['salt'] + '|' + folder).encode()).hexdigest()[:24]
    def lab_key(self): return self.cfg['labKey']
    def lab_kid(self): return 'vt' + hashlib.sha256((self.cfg['labKey']['x'] + self.cfg['labKey']['y']).encode()).hexdigest()[:10]
    # --- NLO Connect's public key
    def rpt_key(self):
        if self.rpt and time.time() - self.rpt_at < 3600: return self.rpt
        d = self.fire.get('meta/rptKey')
        if not d: raise RuntimeError('NLO Connect is not set up yet (no meta/rptKey)')
        f = unfields(d); pub = f.get('pub') or {}
        if not (f.get('kid') and pub.get('x') and pub.get('y')): raise RuntimeError('NLO Connect\'s key is incomplete')
        self.rpt = {'kid': str(f['kid']), 'pub': {'kty': 'EC', 'crv': 'P-256', 'x': pub['x'], 'y': pub['y']}}; self.rpt_at = time.time()
        if self.state.get('kid') != self.rpt['kid']:   # (a new NLO Connect key: everything is sent again)
            self.state['kid'] = self.rpt['kid']; self.state['cases'] = {}
        return self.rpt
    def sealed_fields(self, obj, info, gz=True):
        rk = self.rpt_key(); raw = json.dumps(obj, separators=(',', ':')).encode()
        box = seal_to(rk['pub'], gzip.compress(raw) if gz else raw, info)
        return {'kid': fv(rk['kid']), 'epk': fv(box['epk']), 'iv': fv(box['iv']), 'ct': fv(box['ct'])}, len(box['ct'])
    def put(self, path, fields, create=False):
        w = {'update': {'name': self.fire.name(path), 'fields': fields}, 'updateTransforms': [{'fieldPath': 'at', 'setToServerValue': 'REQUEST_TIME'}]}
        if create: w['currentDocument'] = {'exists': False}
        self.fire.commit([w])
    def delete(self, path): self.fire.commit([{'delete': self.fire.name(path)}])
    # --- one case's summary
    def summary(self, folder, sig):
        key = self.key_of(folder); sc = Scrubber(folder, key); label = short_name(folder)[0]
        res = self.vt.check(folder)
        info = sc.tree(self.vt.case_info(folder), cap=600)
        body = {'app': 'nlo-vt', 'v': 1, 'case': key, 'patient': label, 'checkedAt': iso(), 'filesChangedAt': iso(sig[0]) if sig[0] else '',
                'checkerOk': res['code'] == 0, 'checkerExit': res['code'], 'check': sc.tree(res['json'], cap=1200) if res['json'] is not None else None,
                'checkText': sc.s(res['text'], 20000) if res['text'] else '', 'checkerErrors': sc.s(res['err'], 3000) if res['err'].strip() else '',
                'caseSettings': info, 'pc': os.environ.get('COMPUTERNAME', ''), 'ver': VER}
        body['secondEye'] = sc.tree(self.second_eye(folder, key, res), cap=1500)
        return key, body
    # --- the second eye (nlo_vt_second_eye.py): its settings, kept here in second-eye.json, never in the case folder
    def se_file(self): return os.path.join(self.appdir, 'second-eye.json')
    def se_load(self):
        st = read_json(self.se_file()) or {}
        if not isinstance(st.get('all'), dict): st['all'] = {}
        if not isinstance(st.get('cases'), dict): st['cases'] = {}
        return st
    def se_save(self, st):
        tmp = self.se_file() + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f: json.dump(st, f, indent=1)
        os.replace(tmp, self.se_file())
    def second_eye(self, folder, key, res):
        if SE is None: return {'verdict': 'not checked', 'why': 'the second eye is not installed on the lab PC (%s)' % SE_ERR[:200], 'findings': [], 'rules': []}
        try:
            st = self.se_load()
            settings = SE.merge_settings(st['all'], st['cases'].get(key))
            out = SE.review(res['json'], self.vt.case_info(folder), settings, os.path.join(self.vt.cases_dir, folder), folder)
            out['caseOnly'] = st['cases'].get(key) or {}
            return out
        except Exception as e:
            return {'verdict': 'not checked', 'why': 'the second eye failed on this case (%s)' % str(e)[:300], 'findings': [], 'rules': []}
    def se_apply(self, rid, folder, op):
        """a queued second-eye settings change: scope 'case' (this case) or 'all'; set {name: value or null for the default}"""
        if SE is None: return self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': 'the second eye is not installed on the lab PC', 'steps': []})
        scope = op.get('scope')
        if scope not in ('case', 'all') or (scope == 'case' and not folder):
            return self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': 'scope must be case (with a case) or all', 'steps': []})
        clean, bad = SE.check_settings(op.get('set'), scope == 'case')
        if bad: return self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': bad, 'steps': []})
        st = self.se_load(); key = self.key_of(folder) if folder else ''
        layer = st['all'] if scope == 'all' else st['cases'].setdefault(key, {})
        before = {k: layer.get(k) for k in clean}
        for k, v in clean.items():
            if v is None: layer.pop(k, None)
            else: layer[k] = v
        if scope == 'case' and not layer: st['cases'].pop(key, None)
        self.se_save(st)
        self.log('Second-eye settings changed (%s): %s' % ('all cases' if scope == 'all' else short_name(folder)[0], ', '.join('%s=%s' % kv for kv in clean.items())))
        steps = [{'op': op, 'ok': True, 'exit': 0, 'before': before, 'out': 'Saved for %s. Before: %s' % ('every case' if scope == 'all' else 'this case', json.dumps(before))}]
        after = None
        if scope == 'all':   # (every case is checked again over the next few minutes)
            for f in self.state['cases'].values(): f['sig'] = 0
            self.save_state()
        if folder:
            try: _, after = self.send_case(folder, self.vt.sig(folder))
            except Exception as e: self.log('Could not check %s again: %s' % (short_name(folder)[0], e))
        self.finish(rid, folder, {'ok': True, 'settingsOnly': True, 'steps': steps, 'notRun': 0,
                                  'after': {'checkerOk': after['checkerOk'], 'secondEye': after.get('secondEye')} if after else None})
    def send_case(self, folder, sig, dry=False):
        key, body = self.summary(folder, sig)
        if dry: return key, body
        fields, n = self.sealed_fields(body, 'vtRpt:' + key)
        if n > 900000:
            body['check'] = None; body['checkText'] = (body['checkText'] or '')[:4000]; body['note'] = 'The checker\'s full result was too big to send; ask for it on the lab PC.'
            fields, n = self.sealed_fields(body, 'vtRpt:' + key)
        self.put('vtRpt/' + key, fields)
        self.state['cases'][folder] = {'sig': sig[0], 'key': key, 'at': now_ms()}
        if not body['checkerOk']: self.state['cases'][folder]['retry'] = time.time() + 600   # (the checker failed, e.g. Virtual Tech closed: tried again in 10 minutes)
        self.log('Checked and sent %s (%s): %s' % (body['patient'], key, 'checker OK' if body['checkerOk'] else 'checker exit %d' % body['checkerExit']))
        return key, body
    def scan(self, dry=False):
        live = self.vt.folders(); now = time.time(); checked = 0
        for folder in live:
            sig = self.vt.sig(folder); prev = self.state['cases'].get(folder)
            if prev and abs(prev.get('sig', 0) - sig[0]) < 1e-6 and not (prev.get('retry') and now >= prev['retry']): self.pending.pop(folder, None); continue
            seen = self.pending.get(folder)
            if not seen or abs(seen[0] - sig[0]) > 1e-6: self.pending[folder] = (sig[0], now)
            if now - max(sig[0], self.pending[folder][1] if prev else 0) < SETTLE_S and not dry: continue
            if checked >= MAX_CHECKS_PER_PASS: break
            try: self.send_case(folder, sig, dry); checked += 1
            except Exception as e: self.log('Could not check or send %s: %s' % (short_name(folder)[0], e)); checked += 1
            self.pending.pop(folder, None)
        # cases deleted or moved away: their summaries go too
        for folder in [f for f in list(self.state['cases']) if f not in live]:
            key = self.state['cases'][folder].get('key')
            if not dry and key:
                try: self.delete('vtRpt/' + key)
                except Exception as e: self.log('Could not take down %s: %s' % (key, e)); continue
            self.state['cases'].pop(folder, None)
        if not dry: self.save_state()
        return live
    # --- approved changes
    def poll(self):
        docs = self.fire.list('vtq', 20); ran = 0
        folders = {self.key_of(f): f for f in self.vt.folders()}
        for d in docs:
            rid = d['name'].split('/')[-1]
            if not re.match(r'^q[0-9a-f]{32}$', rid): continue
            if rid in self.state['done']:
                try: self.delete('vtq/' + rid)
                except Exception: pass
                continue
            f = unfields(d)
            if rid in self.state['started']:   # (this PC stopped part way through: not run again)
                self.finish(rid, None, {'ok': False, 'why': 'interrupted', 'steps': [], 'note': 'The lab PC stopped while this change was running. Check the case before trying again; undo is still there.'})
                continue
            try:
                if f.get('kid') != self.lab_kid(): raise ValueError('sealed to another key')
                req = json.loads(open_from(self.lab_key(), {'epk': f['epk'], 'iv': f['iv'], 'ct': f['ct']}, 'vtq:' + rid).decode())
                if req.get('id') != rid or req.get('v') != 1: raise ValueError('not this request')
            except Exception as e:
                self.log('A queued change could not be opened (%s); left for NLO Connect to see' % e)
                self.finish(rid, None, {'ok': False, 'why': 'unreadable', 'steps': []}); continue
            folder = folders.get(str(req.get('case', '')))
            ops = req.get('ops') or []
            se_all = len(ops) == 1 and isinstance(ops[0], dict) and ops[0].get('op') == 'second-eye' and ops[0].get('scope') == 'all'
            if not folder and not se_all: self.finish(rid, None, {'ok': False, 'why': 'no-case', 'steps': []}); continue
            if now_ms() - int(req.get('at', 0)) > REQ_MAX_AGE_S * 1000: self.finish(rid, folder, {'ok': False, 'why': 'expired', 'steps': []}); continue
            self.apply(rid, folder, req); ran += 1
        return ran
    def apply(self, rid, folder, req):
        ops = req.get('ops') or []
        if any(isinstance(op, dict) and op.get('op') == 'look' for op in ops):
            if not all(isinstance(op, dict) and op.get('op') == 'look' for op in ops) or len(ops) > LOOK_MAX:
                return self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': 'pictures go alone, one to %d a request' % LOOK_MAX, 'steps': []})
            return self.look(rid, folder, ops)
        if any(isinstance(op, dict) and op.get('op') == 'second-eye' for op in ops):
            if len(ops) != 1: return self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': 'a second-eye settings change goes alone', 'steps': []})
            return self.se_apply(rid, folder, ops[0])
        sc = Scrubber(folder, self.key_of(folder))
        try: cmds = [op_args(folder, op) for op in ops]
        except ValueError as e: self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': str(e), 'steps': []}); return
        if not cmds or len(cmds) > 32: self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': 'one to 32 changes per request', 'steps': []}); return
        self.state['started'][rid] = now_ms(); self.save_state()
        self.log('Running approved change %s on %s (%d step%s)' % (rid, short_name(folder)[0], len(cmds), '' if len(cmds) == 1 else 's'))
        steps = []; ok = True
        for op, args in zip(ops, cmds):
            code, out, err = self.vt.run(args, timeout=900)
            steps.append({'op': op, 'ok': code == 0, 'exit': code, 'out': sc.s((out[-2500:] + ('\n' + err[-1500:] if err.strip() else '')).strip(), 4000)})
            if code != 0: ok = False; break   # (the rest isn't run once a step fails)
        after = None
        try: _, after = self.send_case(folder, self.vt.sig(folder))
        except Exception as e: self.log('Could not check %s again: %s' % (short_name(folder)[0], e))
        self.finish(rid, folder, {'ok': ok, 'steps': steps, 'notRun': len(cmds) - len(steps), 'after': {'checkerOk': after['checkerOk'], 'check': after['check'], 'checkText': after['checkText'][:6000], 'secondEye': after.get('secondEye')} if after else None})
    def look(self, rid, folder, ops):
        """pictures of the plan's teeth alone (tools\\snapshot.py): read only - nothing in the case folder is written"""
        if not os.path.isfile(self.vt.snap):
            return self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': 'this Virtual Tech has no tools\\snapshot.py to draw the picture', 'steps': []})
        tmp = os.path.join(self.appdir, 'look'); os.makedirs(tmp, exist_ok=True)
        outs = [os.path.join(tmp, '%s-%d.jpg' % (rid, i)) for i in range(len(ops))]
        try: cmds = [look_args(folder, op, out) for op, out in zip(ops, outs)]
        except ValueError as e: return self.finish(rid, folder, {'ok': False, 'why': 'refused', 'note': str(e), 'steps': []})
        sc = Scrubber(folder, self.key_of(folder)); steps = []; pics = []; ok = True
        self.log('Drawing %d picture%s of %s for Claude (%s)' % (len(cmds), '' if len(cmds) == 1 else 's', short_name(folder)[0], rid))
        try:
            for op, args, out in zip(ops, cmds, outs):
                code, so, se = self.vt.run(args, timeout=180, script=self.vt.snap)
                size = os.path.getsize(out) if code == 0 and os.path.isfile(out) else 0
                good = code == 0 and 0 < size <= LOOK_MAX_BYTES
                what = {'op': 'look', 'arch': op.get('arch'), 'view': op.get('view'), 'teeth': [str(t).upper() for t in (op.get('teeth') or [])]}
                steps.append({'op': what, 'ok': good, 'exit': code, 'out': '' if good else sc.s(('the picture came out over %d KB' % (LOOK_MAX_BYTES // 1024)) if code == 0 and size else (se[-1200:] or so[-600:] or 'no picture was made').strip(), 1500)})
                if not good: ok = False; break
                with open(out, 'rb') as f: data = f.read()
                if data[:2] != b'\xff\xd8': steps[-1].update(ok=False, out='what was drawn is not a JPEG'); ok = False; break
                pics.append(dict(what, bytes=len(data), jpeg=base64.b64encode(data).decode()))
        finally:
            for out in outs:
                try: os.remove(out)
                except OSError: pass
        self.finish(rid, folder, {'ok': ok, 'look': True, 'steps': steps, 'notRun': len(cmds) - len(steps), 'pictures': pics})
    def finish(self, rid, folder, res):
        res = dict(res, id=rid, case=self.key_of(folder) if folder else '', patient=short_name(folder)[0] if folder else '', at=iso(), pc=os.environ.get('COMPUTERNAME', ''))
        try:
            fields, _ = self.sealed_fields(res, 'vtr:' + rid)
            try: self.put('vtr/' + rid, fields, create=True)
            except RuntimeError as e:
                if getattr(e, 'code', 0) not in (409, 400): raise
        except Exception as e: self.log('Could not send the result of %s: %s' % (rid, e)); return
        self.state['started'].pop(rid, None)
        self.state['done'] = (self.state['done'] + [rid])[-500:]; self.save_state()
        try: self.delete('vtq/' + rid)
        except Exception: pass
        self.log('Change %s: %s' % (rid, 'done' if res.get('ok') else 'not done (%s)' % res.get('why', 'a step failed')))
    # --- check-in, and the checker's own help (so NLO Connect knows its commands)
    def beat(self, ncases):
        lk = self.lab_key()
        fields = {'pub': fv(pub_of(lk)), 'kid': fv(self.lab_kid()), 'ver': fv('vt ' + VER), 'pc': fv(('Lab PC ' + os.environ.get('COMPUTERNAME', ''))[:120]),
                  'cases': fv(int(ncases)), 'err': fv(self.last_err[:290])}
        self.put('vtLab/lab', fields)
    def send_tool_help(self):
        helps = {}
        for args in (['--help'], ['check', '--help'], ['correct', '--help'], ['undo', '--help'], ['rules']):
            code, out, err = self.vt.run(args, timeout=120)
            helps[' '.join(args)] = (out + ('\n' + err if err.strip() else ''))[-6000:]
        fields, _ = self.sealed_fields({'app': 'nlo-vt', 'tool': True, 'help': helps, 'at': iso(), 'ver': VER}, 'vtRpt:_tool')
        self.put('vtRpt/_tool', fields)

def run_ver(): return VER + '/' + (getattr(SE, 'VER', '?') if SE is not None else 'none')
def stop_file(appdir): return os.path.join(appdir, 'stop')
def run_loop(b, once=False):
    last_scan = 0; last_beat = 0; last_help = 0; n = 0; err_at = 0
    try: os.remove(stop_file(b.appdir))
    except OSError: pass
    while True:
        if os.path.exists(stop_file(b.appdir)):   # (--stop, or --install of a newer version)
            b.log('Stopped (asked to)')
            try: os.remove(stop_file(b.appdir))
            except OSError: pass
            return
        try:
            if os.path.getmtime(b.cfg_file) != getattr(b, '_cfg_m', None): b.load_cfg(); b._cfg_m = os.path.getmtime(b.cfg_file)
        except Exception: pass
        try:
            if time.time() - last_help > 86400: b.send_tool_help(); last_help = time.time()
            b.poll()
            if time.time() - last_scan >= SCAN_S or once: n = len(b.scan()); last_scan = time.time()
            if b.last_err: b.log('Working again'); b.last_err = ''
        except Exception as e:
            m = str(e)
            if m != b.last_err or time.time() - err_at > 1800: b.log('Problem: ' + m); err_at = time.time()
            b.last_err = m
        if time.time() - last_beat >= BEAT_S or once:
            try: b.beat(n); last_beat = time.time()
            except Exception: pass
        if once: return
        until = time.time() + (300 if re.search(r'HTTP (401|403)|sign-in failed', b.last_err) else POLL_S)
        while time.time() < until and not os.path.exists(stop_file(b.appdir)): time.sleep(2)

# ====================================================================== install / modes
def make_logger(appdir):
    path = os.path.join(appdir, 'bridge.log')
    def log(msg):
        line = datetime.now().strftime('%Y-%m-%d %H:%M:%S') + '  ' + msg
        try: print(line, flush=True)
        except Exception: pass
        try:
            if os.path.exists(path) and os.path.getsize(path) > 262144: os.replace(path, path + '.old')
            with open(path, 'a', encoding='utf-8') as f: f.write(line + '\n')
        except Exception: pass
    return log

def single_instance():
    if IS_WIN:
        k32 = ctypes.WinDLL('kernel32', use_last_error=True)
        k32.CreateMutexW.restype = ctypes.c_void_p
        h = k32.CreateMutexW(None, False, 'Local\\NLOVTBridge')
        if not h or ctypes.get_last_error() == 183: return None   # ERROR_ALREADY_EXISTS
        return h
    import fcntl
    f = open(os.path.join(appdir_default(), 'run.lock'), 'w')
    try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB); return f
    except OSError: return None

def stop_running(appdir, wait_s=45):
    """asks a running bridge (v1.1 or newer) to stop, and waits for it; -> True if one stopped"""
    p = stop_file(appdir)
    with open(p, 'w') as f: f.write('stop')
    t = time.time()
    while time.time() - t < wait_s:
        if not os.path.exists(p): return True
        time.sleep(1)
    try: os.remove(p)
    except OSError: pass
    return False

def install_startup(appdir, vtroot):
    me = os.path.abspath(__file__); target = os.path.join(appdir, 'nlo-vt-bridge.py')
    if os.path.normcase(me) != os.path.normcase(target): shutil.copyfile(me, target)
    se = os.path.join(os.path.dirname(me), 'nlo_vt_second_eye.py'); se_t = os.path.join(appdir, 'nlo_vt_second_eye.py')
    if os.path.isfile(se) and os.path.normcase(se) != os.path.normcase(se_t): shutil.copyfile(se, se_t)
    elif not os.path.isfile(se_t): print('Note: nlo_vt_second_eye.py was not next to this file, so the second eye is not installed (put it next to nlo-vt-bridge.py and run --install again).')
    exe = sys.executable; pyw = os.path.join(os.path.dirname(exe), 'pythonw.exe')
    if not os.path.exists(pyw): pyw = exe
    args = '"%s" --vt "%s" --appdir "%s"' % (target, vtroot, appdir)
    if not IS_WIN: return pyw, args, None
    startup = os.path.join(os.environ['APPDATA'], 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
    lnk = os.path.join(startup, 'NLO VT Bridge.lnk')
    q = lambda s: "'" + s.replace("'", "''") + "'"
    ps = ('$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut(%s); $s.TargetPath = %s; $s.Arguments = %s; '
          '$s.WorkingDirectory = %s; $s.WindowStyle = 7; $s.Description = %s; $s.Save()') % (q(lnk), q(pyw), q(args), q(appdir), q('Checks Virtual Tech setups for Claude (NLO Connect)'))
    subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], check=True, creationflags=0x08000000)
    return pyw, args, lnk

def find_vt(given):
    for p in [given, r'C:\NLO\nlo-virtualtech', os.getcwd()]:
        if p and os.path.isfile(os.path.join(p, 'tools', 'checkcorrect.py')) and os.path.isdir(os.path.join(p, 'cases')): return os.path.abspath(p)
    return None

def main():
    ap = argparse.ArgumentParser(description='NLO VT Bridge: Virtual Tech checks and approved corrections for NLO Connect')
    for s in ('install', 'uninstall', 'selftest', 'dryrun', 'once', 'stop'): ap.add_argument('--' + s, action='store_true')
    ap.add_argument('--vt', default=''); ap.add_argument('--appdir', default=''); ap.add_argument('--code', default='')
    a = ap.parse_args()
    appdir = a.appdir or appdir_default(); os.makedirs(appdir, exist_ok=True)
    log = make_logger(appdir)
    if a.stop:
        print('Stopped.' if stop_running(appdir) else 'No running NLO VT Bridge answered (an older one, v1.0, has to be ended in Task Manager: pythonw.exe).')
        return
    if a.uninstall:
        if IS_WIN:
            lnk = os.path.join(os.environ['APPDATA'], 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'NLO VT Bridge.lnk')
            if os.path.exists(lnk): os.remove(lnk)
        for f in ('config.dat', 'state.json'):
            p = os.path.join(appdir, f)
            if os.path.exists(p): os.remove(p)
        print('Removed: it no longer starts with Windows and its settings are gone. A running one stops at the next sign-in (or end pythonw.exe "NLO VT Bridge" in Task Manager).')
        return
    selftest_crypto()
    vtroot = find_vt(a.vt)
    if a.selftest:
        print('Encryption: OK (AES-GCM test vectors, P-256, sealing)')
        if not vtroot: print("Virtual Tech: not found (looked for tools\\checkcorrect.py and cases\\ in C:\\NLO\\nlo-virtualtech)"); return
        vt = VT(vtroot); fl = vt.folders(); print('Virtual Tech: %s, %d live case%s' % (vtroot, len(fl), '' if len(fl) == 1 else 's'))
        if fl:
            r = vt.check(fl[-1]); print('Checker on %s: exit %d, %s' % (short_name(fl[-1])[0], r['code'], 'JSON' if r['json'] is not None else 'text only'))
            if SE is None: print('Second eye: NOT installed (%s)' % SE_ERR)
            else:
                se = SE.review(r['json'], vt.case_info(fl[-1]), SE.defaults(), os.path.join(vt.cases_dir, fl[-1]), fl[-1])
                print('Second eye on %s: %s, %d finding%s' % (short_name(fl[-1])[0], se['verdict'], len(se['findings']), '' if len(se['findings']) == 1 else 's'))
                print('  ' + '\n  '.join('%s: %s' % (x['rule'], x['why']) for x in se['rules'] if x['status'] == 'not checked'))
        lb = None
        try: lb = lab_bridge_login()
        except Exception as e: print('NLO Lab Bridge login: could not be read (%s)' % e)
        print('NLO Lab Bridge login: %s' % ('found' if lb else 'not on this Windows user'))
        return
    if not vtroot: raise SystemExit("Virtual Tech wasn't found: run this on the lab PC, or add --vt \"<the nlo-virtualtech folder>\"")
    if a.install:
        print('NLO VT Bridge - setup'); print('Encryption check: OK'); print('Virtual Tech: ' + vtroot)
        login = None
        if a.code: login = read_setup_code(a.code)
        else:
            try: login = lab_bridge_login(); login = check_login(login) if login else None
            except Exception as e: print('(Could not use NLO Lab Bridge\'s login: %s)' % e); login = None
            if login: print("Using the lab PC's NLO Cases login (from NLO Lab Bridge).")
            else:
                import getpass
                login = read_setup_code(getpass.getpass('Paste the setup code from NLO Cases (Team & security -> Lab PC), then press Enter: '))
        old = None
        cfgp = os.path.join(appdir, 'config.dat')
        if os.path.exists(cfgp):
            try: old = load_secret(cfgp)
            except Exception: old = None
        cfg = {'login': login, 'labKey': (old or {}).get('labKey') or new_keypair(), 'salt': (old or {}).get('salt') or secrets.token_hex(16)}
        save_secret(cfgp, cfg); print('Settings saved for this Windows user only (encrypted by Windows).')
        b = Bridge(appdir, vtroot, log); b.load_cfg()
        b.fire.token(); print('Signed in to NLO Cases: OK')
        try: b.rpt_key(); print("Found NLO Connect's key: OK")
        except Exception as e: raise SystemExit("NLO Connect isn't ready for Virtual Tech yet (%s). Nothing else was changed; run this again once it is." % e)
        b.beat(len(b.vt.folders())); print('Checked in with NLO Connect: OK')
        if stop_running(appdir): print('Stopped the one that was running, to start this version.')
        pyw, args, lnk = install_startup(appdir, vtroot)
        if lnk: print('Starts with Windows: ' + lnk)
        if IS_WIN:
            subprocess.Popen([pyw] + [x for x in re.findall(r'"([^"]*)"', args)[0:1]] + ['--vt', vtroot, '--appdir', appdir], creationflags=0x00000008 | 0x00000200, close_fds=True)
            print('Started. It runs in the background (no window) and checks your %d cases in the next few minutes. You can close this window.' % len(b.vt.folders()))
        return
    b = Bridge(appdir, vtroot, log); b.load_cfg()
    if a.dryrun:
        fl = b.vt.folders(); print('%d live cases' % len(fl))
        for f in fl[:3]:
            key, body = b.send_case(f, b.vt.sig(f), dry=True)
            print(json.dumps({k: body[k] for k in ('case', 'patient', 'checkerOk', 'checkerExit')}), '| result size %d bytes' % len(json.dumps(body)))
        return
    h = single_instance()
    if not h: print('NLO VT Bridge is already running on this PC.'); return
    log('Started v%s, watching %s' % (VER, vtroot))
    run_loop(b, once=a.once)

if __name__ == '__main__':
    try: main()
    except SystemExit: raise
    except KeyboardInterrupt: pass
    except Exception as e:
        print('NLO VT Bridge: ' + str(e)); traceback.print_exc()
        if '--install' in sys.argv: input('Press Enter to close...') if sys.stdin and sys.stdin.isatty() else None
        sys.exit(1)
