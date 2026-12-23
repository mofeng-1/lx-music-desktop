import { AiRecommend } from '@common/aiRecommend'
import { rendererInvoke } from '@common/rendererIpc'

/**
 * Renderer-side singleton. The business class receives a thin IPC adapter so
 * it remains testable in plain Node and has no direct Electron dependency.
 */
export const aiRecommend = new AiRecommend({
  invoker: (channel: string, params?: unknown) => {
    return params === undefined
      ? rendererInvoke(channel)
      : rendererInvoke(channel, params)
  },
})
