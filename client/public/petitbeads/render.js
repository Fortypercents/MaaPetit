const Drawing = (() => {
  const { colors, grass, stamps, light, ink } = Beads
  const css = (color) => 'rgb(' + color.join(',') + ')'
  function canvas(w, h) {
    const el = document.createElement('canvas')
    el.width = w
    el.height = h
    return el
  }
  const { code } = Beads
  async function load() {
    await Promise.all(
      tiles.map(async ({ tex }, id) => {
        const im = new Image()
        im.src = tex
        await im.decode()
        Terrain.prepare(id, im)
      }),
    )
  }
  function stamp(ctx, id, x, y, size, tint = css(ink)) {
    const { mask, type } = stamps[id]
    ctx.save()
    ctx.translate(x + size / 2, y + size / 2)
    ctx.scale(size, size)
    ctx.strokeStyle = tint
    ctx.lineWidth = 0.19
    ctx.beginPath()
    const ends = [
      [0, -0.505],
      [0.505, 0],
      [0, 0.505],
      [-0.505, 0],
    ].filter((_, i) => mask & (1 << i))
    if (type === '弧线') {
      ctx.moveTo(...ends[0])
      ctx.bezierCurveTo(...ends[0].map((v) => v * 0.45), ...ends[1].map((v) => v * 0.45), ...ends[1])
    } else {
      ends.forEach((point) => {
        ctx.moveTo(...point)
        ctx.lineTo(0, 0)
      })
      ctx.fillStyle = tint
      ctx.fillRect(-0.095, -0.095, 0.19, 0.19)
    }
    ctx.stroke()
    ctx.restore()
  }
  function lawn(ctx, w, h, s) {
    ctx.fillStyle = css(grass)
    ctx.fillRect(0, 0, w * s, h * s)
    let seed = 55
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const gradient = ctx.createLinearGradient(0, 0, w * s * 0.3, h * s)
    gradient.addColorStop(0, '#dbed613f')
    gradient.addColorStop(0.6, '#4ea0581a')
    gradient.addColorStop(1, '#31895f33')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w * s, h * s)
    for (let i = 0; i < w * h * 2; i++) {
      const x = random() * w * s,
        y = random() * h * s
      ctx.fillStyle = random() < 0.5 ? '#4277350a' : '#efff990d'
      ctx.beginPath()
      ctx.ellipse(x, y, s * 0.75, s * 0.43, -0.35, 0, 7)
      ctx.fill()
      if (random() < 0.075) {
        ctx.fillStyle = random() < 0.5 ? '#448c3f4a' : '#ffffad70'
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - s * 0.14, y - s * 0.2)
        ctx.lineTo(x + s * 0.04, y - s * 0.08)
        ctx.lineTo(x + s * 0.2, y - s * 0.25)
        ctx.lineTo(x + s * 0.11, y)
        ctx.fill()
      }
    }
  }
  function matches(c, filter) {
    return filter === null || c.tile === filter || stamps[c.stamp]?.name === filter
  }
  function raster(model, plan, filter = null, layer = 'all', { lighting = 'sun', prints = true } = {}) {
    const { w, h, cells } = model
    const s = Math.min(plan ? 56 : 40, Math.floor(4800 / Math.max(w, h)))
    const out = canvas(w * s, h * s),
      ctx = out.getContext('2d')
    if (!plan) {
      if (model.roads !== w * h) lawn(ctx, w, h, s)
      Terrain.draw(ctx, model, s)
    }
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i],
        col = i % w,
        row = Math.floor(i / w),
        x = col * s,
        y = row * s
      const id = plan && layer === 'stamp' ? -1 : c.tile
      if (!plan) {
        if (prints && c.stamp >= 0) stamp(ctx, c.stamp, x, y, s, '#fffddfea')
      } else {
        const hasStamp = layer !== 'tile' && c.stamp >= 0
        ctx.fillStyle = id >= 0 ? css(colors[id]) : hasStamp ? '#476359' : '#fbfdfa'
        ctx.fillRect(x, y, s, s)
        const tint = id < 0 || light(colors[id]) < 0.605 ? '#ffffff' : '#233831'
        if (id >= 0) {
          const size = hasStamp ? 0.32 : 0.56
          ctx.fillStyle = tint
          ctx.font = 'bold ' + s * size + 'px Arial'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(
            code(id),
            x + s * (hasStamp ? 0.265 : 0.5),
            y + s * 0.53,
            s * (hasStamp ? 0.395 : 0.9),
          )
        }
        if (hasStamp) {
          if (id >= 0) stamp(ctx, c.stamp, x + s * 0.55, y + s * 0.315, s * 0.37, tint)
          else stamp(ctx, c.stamp, x + s * 0.18, y + s * 0.18, s * 0.64, tint)
        }
      }
    }
    if (!plan) Terrain.light(ctx, lighting)
    if (filter !== null) {
      ctx.fillStyle = '#f2f7f2d9'
      cells.forEach((c, i) => {
        if (!matches(c, filter)) ctx.fillRect((i % w) * s, Math.floor(i / w) * s, s, s)
      })
    }
    return out
  }

  // Rotate on the ground plane first, then tilt the camera. The bounding
  // rectangle also sets the size of the preview PNG, including its corners.
  function camera({ w, h }, { yaw = 0, tilt = 32 } = {}) {
    const radians = Math.PI / 180
    const c = Math.cos(yaw * radians), s = Math.sin(yaw * radians)
    return {
      c, s,
      span: w * c + h * Math.abs(s),
      rows: h * c + w * Math.abs(s),
      ratio: Math.cos(tilt * radians),
      depth: 0.12 * Math.sin(tilt * radians) / Math.sin(32 * radians),
    }
  }

  function project(model, width, height, perspective, zoom, pan, format = 'screen', view) {
    const { w, h } = model
    const frame = camera(model, perspective ? view : { tilt: 0 })
    const { c, s, span, rows, ratio, depth } = frame
    const [side, top, bottom] =
      format === 'image'
        ? [0, 0, 0]
        : format === 'print'
          ? [44, 42, 22]
          : width < 500
            ? [24, 27, 58]
            : [38, 35, 71]
    const step = zoom * Math.min((width - 2 * side) / span, (height - top - bottom) / rows / ratio)
    const cx = width / 2 + pan.x,
      y0 = top + (height - top - bottom - step * rows * ratio) / 2 + pan.y
    const scale = (v) => (1 - depth) / (1 - depth * v / rows)
    function point(x, y) {
      const dx = x - w / 2, dy = y - h / 2
      const u = c * dx - s * dy, v = s * dx + c * dy + rows / 2
      const unit = step * scale(v)
      return [cx + u * unit, y0 + v * ratio * unit]
    }
    function scanY(y) {
      const dy = (y - y0) / step / ratio
      return dy / (1 - depth + depth * dy / rows)
    }
    function inverse(x, y) {
      const v = scanY(y), u = (x - cx) / step / scale(v)
      return [w / 2 + c * u + s * (v - rows / 2), h / 2 - s * u + c * (v - rows / 2)]
    }
    return { ...frame, point, inverse, step, scanY, scale, cx, y0 }
  }

  // One reusable, bounded texture per live raster. Panning, changing tilt
  // and hovering over cells do not require another ground-plane rotation.
  const rotations = new WeakMap()
  function rotated(base, { w, h }, { c, s, span, rows }, exporting) {
    if (!s) return base
    const old = exporting ? undefined : rotations.get(base)
    if (old?.s === s) return old.canvas
    const unit = Math.min(base.width / w, (exporting ? 4800 : 2048) / Math.max(span, rows))
    const out = old?.canvas || canvas(1, 1)
    out.width = Math.ceil(span * unit)
    out.height = Math.ceil(rows * unit)
    const ctx = out.getContext('2d')
    ctx.translate(out.width / 2, out.height / 2)
    ctx.scale(out.width / span, out.height / rows)
    ctx.transform(c, s, -s, c, 0, 0)
    ctx.drawImage(base, -w / 2, -h / 2, w, h)
    if (!exporting) rotations.set(base, { s, canvas: out })
    return out
  }

  function draw(ctx, model, base, projection, { grid, plan, active = -1, exporting = false, dark = false }) {
    const { w, h } = model,
      { point, step, depth, span, rows, ratio, scale, scanY, cx, y0 } = projection
    const outline = (x, y, w, h) => {
      ctx.beginPath()
      ctx.moveTo(...point(x, y))
      ctx.lineTo(...point(x + w, y))
      ctx.lineTo(...point(x + w, y + h))
      ctx.lineTo(...point(x, y + h))
      ctx.closePath()
    }
    ctx.save()
    if (!exporting) {
      ctx.shadowColor = '#27533c25'
      ctx.shadowOffsetY = 3
      ctx.shadowBlur = 13
      ctx.fillStyle = '#a2ca79'
      outline(0, 0, w, h)
      ctx.fill()
      ctx.shadowColor = 'transparent'
    }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'medium'
    if (!depth) ctx.drawImage(base, ...point(0, 0), step * w, step * h)
    else {
      const texture = rotated(base, model, projection, exporting)
      const dpr = ctx.getTransform().a
      const bottom = Math.min(y0 + rows * step * ratio, ctx.canvas.height / dpr)
      for (let y = Math.max(y0, 0); y < bottom; y += 1 / dpr) {
        const r = scanY(y), end = scanY(y + 1 / dpr)
        const width = span * step * scale(r)
        ctx.drawImage(
          texture,
          0,
          (r * texture.height) / rows,
          texture.width,
          ((end - r) * texture.height) / rows,
          cx - width / 2,
          y,
          width,
          1.1 / dpr,
        )
      }
    }
    if (grid) {
      const interval = step < 7 ? 5 : 1
      for (const heavy of [false, true]) {
        ctx.beginPath()
        for (let i = interval; i < w; i += interval)
          if ((i % 5 === 0) === heavy) {
            ctx.moveTo(...point(i, 0))
            ctx.lineTo(...point(i, h))
          }
        for (let i = interval; i < h; i += interval)
          if ((i % 5 === 0) === heavy) {
            ctx.moveTo(...point(0, i))
            ctx.lineTo(...point(w, i))
          }
        if (plan) {
          ctx.lineWidth = heavy ? 2.25 : 1.3
          ctx.strokeStyle = '#ffffffa8'
          ctx.stroke()
        }
        ctx.lineWidth = heavy ? 1.15 : 0.75
        ctx.strokeStyle = plan ? (heavy ? '#152e29aa' : '#172f2955') : heavy ? '#26482042' : '#28462429'
        ctx.stroke()
      }
      const font = exporting ? 14 : step < 11 ? 10 : 12
      ctx.font = '500 ' + font + 'px Segoe UI, sans-serif'
      const dim = dark && !exporting
      const axisColor = exporting ? '#627b70' : dim ? '#cacaca' : '#535353'
      const axisBacking = dim ? '#242424ed' : '#ffffffde'
      ctx.fillStyle = axisColor
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const every = step >= 26 || exporting ? 1 : step < 3 ? 20 : step < 6 ? 10 : 5
      const show = (i, count) => i === 1 || i % every === 0 || (i === count && (i % every) * step >= 26)
      for (let i = 1; i <= w; i++)
        if (show(i, w)) {
          const [x, y] = point(i - 0.5, 0)
          if (y < 26) {
            ctx.fillStyle = axisBacking
            ctx.fillRect(x - 12, 0, 24, 20)
            ctx.fillStyle = exporting ? '#36574b' : dim ? axisColor : '#333333'
          }
          ctx.fillText(i, x, Math.max(10, y - 15))
        }
      ctx.textAlign = 'right'
      for (let i = 1; i <= h; i++)
        if (show(i, h)) {
          const [x, y] = point(0, i - 0.5)
          if (x < 28) {
            ctx.fillStyle = axisBacking
            ctx.fillRect(0, y - 9, 24, 18)
            ctx.fillStyle = exporting ? '#36574b' : dim ? axisColor : '#333333'
          }
          ctx.fillText(i, Math.max(21, x - 10), y)
        }
    }
    outline(0, 0, w, h)
    ctx.strokeStyle = plan ? '#94a49c' : '#36632952'
    ctx.lineWidth = 1
    ctx.stroke()
    if (active >= 0) {
      outline(active % w, Math.floor(active / w), 1, 1)
      ctx.strokeStyle = '#2563eb'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    ctx.restore()
  }
  return { canvas, code, load, stamp, css, raster, project, draw, camera }
})()
