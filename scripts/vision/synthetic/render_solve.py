import json, os, sys, subprocess
import numpy as np, cv2
# Renders a clean solve video of a stickerless cube. Computer-drawn: results on it say
# nothing about accuracy on real footage.
# python3 render_solve.py <spec.json> <out.mp4> <yaw> <pitch>   (GAP and TURN env: seconds)
COL = {'U':(235,235,238),'R':(215,35,55),'F':(30,185,85),'D':(232,228,50),'L':(250,115,30),'B':(30,100,210)}
def rot(axis, a):
    axis = np.array(axis, float); axis /= np.linalg.norm(axis)
    K = np.array([[0,-axis[2],axis[1]],[axis[2],0,-axis[0]],[-axis[1],axis[0],0]])
    return np.eye(3) + np.sin(a)*K + (1-np.cos(a))*K@K
N = {'U':(0,1,0),'R':(1,0,0),'F':(0,0,1),'D':(0,-1,0),'L':(-1,0,0),'B':(0,0,-1)}
def pos(f,r,c):
    return {'U':(c-1,1,r-1),'R':(1,1-r,1-c),'F':(c-1,1-r,1),'D':(c-1,-1,1-r),'L':(-1,1-r,c-1),'B':(1-c,1-r,-1)}[f]
def rounded(h, rad):
    pts=[]
    for cx,cy,s in ((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
        for a in np.radians(np.linspace(s,s+90,5)):
            pts.append((cx*(h-rad)+rad*np.cos(a), cy*(h-rad)+rad*np.sin(a)))
    return pts
W,H,DIST,FOCAL = 540,960,14.0,1350.0
def draw(state, move, progress, view):
    img = np.full((H,W,3), (150,148,145), np.uint8)
    stickers=[]
    for fi,f in enumerate('URFDLB'):
        n = np.array(N[f],float)
        for r in range(3):
            for c in range(3):
                p = np.array(pos(f,r,c),float)
                M = view
                if move and p @ N[move[0]] == 1:
                    turns = {'':1,"'":-1,'2':2}[move[1:]]
                    M = view @ rot(N[move[0]], -turns*np.pi/2*progress)
                centre = M @ (p + 0.5*n); normal = M @ n
                eye = centre - np.array([0,0,DIST])
                if normal @ eye >= 0: continue
                a, b = [i for i in range(3) if n[i]==0]
                def project(pts, scale):
                    out=[]
                    for u,v in pts:
                        q = p + 0.5*n; q[a]+=u; q[b]+=v
                        cam = M @ q
                        out.append((W/2 + FOCAL*cam[0]/(DIST-cam[2]), H/2 - FOCAL*cam[1]/(DIST-cam[2])))
                    return (np.array(out)*8).astype(np.int32)
                depth = -np.linalg.norm(eye)
                shade = 0.8 + 0.2*max(0, normal @ np.array([0.2,0.5,0.84]))
                stickers.append((depth, project(rounded(0.5,0.02),1), project(rounded(0.45,0.12),1), [int(v*shade) for v in COL[state[fi*9+r*3+c]]]))
    for _,back,front,color in sorted(stickers, key=lambda s:s[0]):
        cv2.fillConvexPoly(img, back, (20,20,20), cv2.LINE_AA, 3)
        cv2.fillConvexPoly(img, front, color, cv2.LINE_AA, 3)
    return img
spec = json.load(open(sys.argv[1]))
yaw, pitch = float(sys.argv[3]), float(sys.argv[4])
FPS, GAP, TURN = 30, float(os.environ.get('GAP',1.5)), float(os.environ.get('TURN',0.35))
states, moves = spec['states'], spec['moves']
p = subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-crf','20','-pix_fmt','yuv420p',sys.argv[2]], stdin=subprocess.PIPE)
for n in range(int(FPS*(GAP*len(moves)+2.5))):
    t = n/FPS
    view = rot((1,0,0), np.radians(pitch + 3*np.sin(t*1.3))) @ rot((0,1,0), np.radians(yaw + 4*np.sin(t*0.9)))
    k = int((t-1.0)//GAP) if t>=1.0 else -1
    into = t-1.0-k*GAP
    if 0 <= k < len(moves) and into < TURN:
        frame = draw(states[k], moves[k], into/TURN, view)
    else:
        frame = draw(states[min(max(k+1,0), len(moves))], None, 0, view)
    p.stdin.write(frame.tobytes())
p.stdin.close(); p.wait()
