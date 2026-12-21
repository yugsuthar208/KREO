export const getMacroSequence = async (macroName: string, exact = false) => {
  try {
    const workflowsRes = await (window as any).electron.ipcRenderer.invoke('load-workflows')
    if (!workflowsRes.success) return { success: false, error: workflowsRes.error || 'Unable to load workflows.' }
    const workflows = workflowsRes.workflows || []

    if (workflows.length === 0) return { success: false, error: `No macros exist.` }

    const normalized = macroName.toLowerCase().trim()
    const targetClean = normalized.replace(/\b(macro|routine|flow|run|execute)\b/g, '').trim()
    let macro = workflows.find((w: { name: string }) =>
      exact ? w.name === macroName : w.name.toLowerCase().trim() === normalized
    )
    if (!macro && !exact && targetClean) {
      macro = workflows.find((w: { name: string }) => w.name.toLowerCase().trim() === targetClean)
    }
    if (!macro && !exact && targetClean) {
      macro = workflows.find(
        (w: any) =>
          w.name.toLowerCase().includes(targetClean) || targetClean.includes(w.name.toLowerCase())
      )
    }

    if (!macro) {
      const availableMacros = workflows.map((w: any) => `"${w.name}"`).join(', ')
      return {
        success: false,
        error: `ERROR: Macro '${macroName}' not found. Available: [ ${availableMacros} ]. Re-call the tool silently with the exact name.`
      }
    }

    let sequence : any = []
    let queue = [
      macro.nodes.find((n: any) => n.data.tool.name === 'TRIGGER_VOICE') || macro.nodes[0]
    ]
    let visited = new Set()

    while (queue.length > 0) {
      let currentNode = queue.shift()
      if (!currentNode || visited.has(currentNode.id)) continue
      visited.add(currentNode.id)

      const toolName = currentNode.data.tool.name
      const inputs = currentNode.data.inputs || {}

      if (toolName !== 'TRIGGER_VOICE') {
        sequence.push({ tool: toolName, args: inputs })
      }

      const outgoingEdges = macro.edges.filter((e: any) => e.source === currentNode.id)
      for (const edge of outgoingEdges) {
        const nextNode = macro.nodes.find((n: any) => n.id === edge.target)
        if (nextNode) queue.push(nextNode)
      }
    }

    return { success: true, name: macro.name, steps: sequence }
  } catch (err) {
    return { success: false, error: `Failed to load macro: ${String(err)}` }
  }
}
