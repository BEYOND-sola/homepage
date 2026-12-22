// Mux the foreground and both mattes in one H.264 track. Sharing the
// presentation timestamp avoids a one-frame fringe during a seek.
import { readFileSync, statSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { orbitDuration } from '../orbit.js'

const fps = 24
const count = orbitDuration * fps
const first = 215
const midpoint = count / 2
const root = resolve(process.argv[2])
const header = readFileSync(join(root, 'earth', 'f0000.png'))
const width = header.readUInt32BE(16)
if (![1920, 2560].includes(width) || header.readUInt32BE(20) !== (width * 9) / 16)
  throw new Error('Expected 1080p or 1440p Cycles plates')
const qhd = width === 2560
const destination = resolve(process.argv[3] || (qhd ? 'assets/orbit-2k.mp4' : 'assets/orbit-cycles.mp4'))
const stream = join(dirname(destination), 'orbit-stream.mp4')
const low = join(dirname(destination), 'orbit-low.mp4')
const ffmpeg = process.env.FFMPEG || 'ffmpeg'

for (const [pass, start] of [
  ['earth', 0],
  ['station', first],
]) {
  for (let frame = start; frame <= midpoint; frame++) {
    const file = join(root, pass, 'f' + String(frame).padStart(4, '0') + '.png')
    if (statSync(file).size < 1024) throw new Error('Incomplete frame ' + file)
  }
}

const inputs = ['earth', 'station'].flatMap((name, i) => [
  '-framerate',
  String(fps),
  '-start_number',
  String(i ? first : 0),
  '-i',
  join(root, name, 'f%04d.png'),
])
const colour = 'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709'
// Pack the foreground and both mattes before reversing the path. This
// keeps every occluder on the right frame, even during a quality change.
const graph = [
  `[0:v]trim=end_frame=${midpoint + 1},format=gbrap[planet]`,
  `[1:v]trim=end_frame=${midpoint - first + 1},format=gbrap,split[model][silhouette]`,
  '[model]setpts=PTS-STARTPTS+' + first + '[ship]',
  '[silhouette]alphaextract,tpad=start=' + first + '[occlusion]',
  '[planet][ship]overlay=format=gbrp:alpha=straight:eof_action=pass:repeatlast=0,format=gbrap,split[beauty][coverage]',
  '[beauty]premultiply=inplace=1,format=gbrp[rgb]',
  '[coverage]alphaextract[combined]',
  '[combined][occlusion]mergeplanes=format=gbrp:map0s=0:map1s=1:map2s=0[matte]',
  '[rgb][matte]vstack,scale=out_color_matrix=bt709,format=yuv420p,' + colour + ',split[outbound][inbound]',
  // Play 0..659, then 660..1. Neither the turnaround nor the horizon
  // has a duplicate frame. No reverse seeks are needed in the browser.
  `[outbound]trim=end_frame=${midpoint},setpts=PTS-STARTPTS[pull]`,
  '[inbound]trim=start_frame=1,reverse,setpts=PTS-STARTPTS[push]',
  // Assign integer frame ticks so rounding the concat end timestamp
  // cannot cause an fps filter to drop the final return frame.
  `[pull][push]concat=n=2:v=1:a=0,settb=1/${fps},setpts=N[film]`,
].join(';')

// Preserve all 1080 lines of rendered colour. The automatic version can
// block stars and resolve foreground occlusion with a smaller matte.
const compact = [
  '[0:v]split[a][b]',
  '[a]crop=1920:1080:0:0[rgb]',
  '[b]crop=1920:1080:0:1080,scale=960:540:flags=area,setsar=1,pad=1920:540:0:0[matte]',
  '[rgb][matte]vstack,' + colour + '[film]',
].join(';')

const small = [
  '[0:v]split[a][b]',
  '[a]crop=1920:1080:0:0,scale=960:540:flags=area,setsar=1[rgb]',
  '[b]crop=1920:1080:0:1080,scale=480:270:flags=area,setsar=1,pad=960:270:0:0[matte]',
  '[rgb][matte]vstack,' + colour + '[film]',
].join(';')

const folder = mkdtempSync(join(tmpdir(), 'orbit-'))
const master = join(folder, 'roundtrip.mp4')
function run(args) {
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'warning', '-xerror', '-nostdin', '-y', ...args], {
    stdio: 'inherit',
  })
}

function checkCount(file) {
  const report = execFileSync(
    ffmpeg,
    [
      '-loglevel',
      'error',
      '-nostdin',
      '-progress',
      'pipe:1',
      '-i',
      file,
      '-map',
      '0:v',
      '-c:v',
      'copy',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  )
  const frames = Number([...report.matchAll(/^frame=(\d+)/gm)].at(-1)?.[1])
  if (frames !== count) throw Error(`${file} has ${frames} frames, expected ${count}`)
}

// Encode both HD renditions from the lossless composite. Constant keyframe
// spacing allows precise seeks and two-pass rates keep each file <100 MiB.
function encode(output, rate, options = [], input = master) {
  for (const pass of [1, 2]) {
    console.log(output, 'pass', pass)
    run([
      '-i',
      input,
      '-an',
      ...options,
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-b:v',
      rate,
      '-g',
      String(fps * 2),
      '-sc_threshold',
      '0',
      '-threads',
      '12',
      '-pass',
      String(pass),
      '-passlogfile',
      join(folder, 'x264'),
      '-metadata',
      'comment=Earth maps by Solar System Scope (CC BY 4.0) https://www.solarsystemscope.com/textures/',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      ...(pass === 1 ? ['-f', 'null', '-'] : ['-movflags', '+faststart', output]),
    ])
  }
  checkCount(output)
  console.log(output, statSync(output).size, 'bytes')
}

try {
  console.log('Compositing', count, 'frames in', folder)
  run([
    ...inputs,
    '-filter_complex_threads',
    '4',
    '-filter_complex',
    graph,
    '-map',
    '[film]',
    '-frames:v',
    String(count),
    '-r',
    String(fps),
    '-fps_mode',
    'cfr',
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-qp',
    '0',
    '-threads',
    '10',
    master,
  ])
  checkCount(master)
  if (qhd) {
    // Keep the full-resolution matte under the 1440p colour plate.
    encode(destination, '14300k', ['-level:v', '5.1', '-refs', '4'])
  } else {
    encode(destination, '13900k')
    encode(stream, '1720k', [
      '-filter_complex',
      compact,
      '-map',
      '[film]',
      '-maxrate',
      '1950k',
      '-bufsize',
      '1450k',
    ])
    encode(
      low,
      '292k',
      ['-filter_complex', small, '-map', '[film]', '-maxrate', '329k', '-bufsize', '235k'],
      destination,
    )
  }
} finally {
  rmSync(folder, { recursive: true, force: true })
}
