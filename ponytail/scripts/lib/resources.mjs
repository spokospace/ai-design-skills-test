// One resource sample: total CPU load, free RAM and the working set of a
// process tree. CPU and the tree come from CIM (Get-Counter fails on a Polish
// Windows and Win32_Processor.LoadPercentage always reads 0 on this laptop);
// free RAM comes from Node. A failed CIM read gives null, never a healthy guess.
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const SCRIPT = (pid) => `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, WorkingSetSize
$byId = @{}; $kids = @{}
foreach ($p in $all) { $byId[[int]$p.ProcessId] = $p; $kids[[int]$p.ParentProcessId] += ,$p }
$sum = 0; $queue = New-Object System.Collections.Queue; $queue.Enqueue(${pid}); $seen = @{}
while ($queue.Count) { $id = $queue.Dequeue(); if ($seen[$id]) { continue }; $seen[$id] = 1
  if ($byId[$id]) { $sum += $byId[$id].WorkingSetSize }
  foreach ($c in $kids[$id]) { $queue.Enqueue([int]$c.ProcessId) } }
$cpu = (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
"$cpu $([math]::Round($sum/1MB))"`;

export function sample(pid) {
  const freeGb = Math.round(os.freemem() / 2 ** 30 * 10) / 10;
  try {
    const [cpu, treeMb] = execFileSync('powershell', ['-NoProfile', '-Command', SCRIPT(pid)], { encoding: 'utf8', windowsHide: true })
      .trim().split(/\s+/).map(Number);
    return { cpu, freeGb, treeMb };
  } catch {
    return { cpu: null, freeGb, treeMb: null };
  }
}
