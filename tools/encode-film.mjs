// Mux the foreground and both mattes in one H.264 track. Sharing the
// presentation timestamp avoids a one-frame fringe during a seek.
import { statSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { orbitDuration } from '../orbit.js'

const fps = 24
const count = orbitDuration * fps
const first = 215
const end = 800
const root = resolve(process.argv[2])
const destination = resolve(process.argv[3] || 'assets/orbit-cycles.mp4')
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
for (const [pass, start, stop] of [
  ['earth', 0, count],
  ['station', first, end],
]) {
  for (let frame = start; frame < stop; frame++) {
    const file = join(root, pass, 'f' + String(frame).padStart(4, '0') + '.png')
    if (statSync(file).size < 1024) throw new Error('Incomplete frame ' + file)
  }
}

const graph = [
  '[0:v]format=gbrap[planet]',
  '[1:v]format=gbrap,split[model][silhouette]',
  '[model]setpts=PTS-STARTPTS+' + first + '[ship]',
  '[silhouette]alphaextract,tpad=start=' + first + ':stop=' + (count - end) + '[occlusion]',
  '[planet][ship]overlay=format=gbrp:alpha=straight:eof_action=pass:repeatlast=0,format=gbrap,split[beauty][coverage]',
  '[beauty]premultiply=inplace=1,format=gbrp[rgb]',
  // Both luminance-dominant planes carry full coverage. The blue
  // plane isolates the hull where it crosses the planetary limb.
  '[coverage]alphaextract[combined]',
  '[combined][occlusion]mergeplanes=format=gbrp:map0s=0:map1s=1:map2s=0[matte]',
  '[rgb][matte]vstack,scale=out_color_matrix=bt709,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709[film]',
].join(';')
const inputs = ['earth', 'station'].flatMap((name, i) => [
  '-framerate',
  String(fps),
  '-start_number',
  String(i ? first : 0),
  '-i',
  join(root, name, 'f%04d.png'),
])
execFileSync(
  ffmpeg,
  [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-xerror',
    '-nostdin',
    '-y',
    ...inputs,
    '-filter_complex',
    graph,
    '-map',
    '[film]',
    '-frames:v',
    String(count),
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '14',
    '-g',
    String(fps * 2),
    '-threads',
    '10',
    '-metadata',
    'comment=Earth maps by Solar System Scope (CC BY 4.0) https://www.solarsystemscope.com/textures/',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-movflags',
    '+faststart',
    destination,
  ],
  { stdio: 'inherit' },
)
console.log(destination, statSync(destination).size, 'bytes')

// Preserve all 1080 lines of the rendered colour. A smaller averaged
// matte is enough to block stars and resolve foreground occlusion.
const stream = join(dirname(destination), 'orbit-stream.mp4')
const filter = [
  '[0:v]split[a][b]',
  '[a]crop=1920:1080:0:0[rgb]',
  '[b]crop=1920:1080:0:1080,scale=960:540:flags=area,setsar=1,pad=1920:540:0:0[matte]',
  '[rgb][matte]vstack,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709[film]',
].join(';')
const log = mkdtempSync(join(tmpdir(), 'orbit-pass-'))
try {
  for (const pass of [1, 2]) {
    execFileSync(
      ffmpeg,
      [
        '-v',
        'warning',
        '-xerror',
        '-y',
        '-nostdin',
        '-i',
        destination,
        '-an',
        '-filter_complex',
        filter,
        '-map',
        '[film]',
        '-c:v',
        'libx264',
        '-preset',
        'slow',
        '-b:v',
        '1720k',
        '-maxrate',
        '1950k',
        '-bufsize',
        '1450k',
        '-g',
        String(fps * 2),
        '-threads',
        '12',
        '-sc_threshold',
        '0',
        '-pass',
        String(pass),
        '-passlogfile',
        join(log, 'hd-pass'),
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        ...(pass === 1 ? ['-f', 'null', '-'] : ['-movflags', '+faststart', stream]),
      ],
      { stdio: 'inherit' },
    )
  }
} finally {
  rmSync(log, { recursive: true, force: true })
}
console.log(stream, statSync(stream).size, 'bytes')
