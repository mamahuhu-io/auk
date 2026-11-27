/** Show a safe recovery message when local startup cannot finish. */
export function showLocalStartupFailure(target: Element) {
  const chinese = (document.documentElement.lang || navigator.language)
    .toLowerCase()
    .startsWith("zh")
  const message = document.createElement("p")
  message.setAttribute("role", "alert")
  message.textContent = chinese
    ? "本地数据初始化失败，请重新启动 Auk 后重试。此操作未删除你的文件。"
    : "Local data could not be initialized. Restart Auk to retry. Your files have not been deleted."
  target.replaceChildren(message)
}
