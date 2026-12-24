import { Box, History, Layers } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { CollectionSidebar } from './CollectionSidebar'
import { HistoryPanel } from './HistoryPanel'
import { EnvironmentPanel } from './EnvironmentPanel'
import { useApiStudioStore } from '../stores/apiStudioStore'

const TABS = [
  { value: 'collections', label: 'Collections', icon: Box },
  { value: 'environments', label: 'Environments', icon: Layers },
  { value: 'history', label: 'History', icon: History }
]

export function LeftPanel() {
  const historyCount = useApiStudioStore((s) => s.history.length)
  const envCount = useApiStudioStore((s) => s.environments.length)
  const counts: Record<string, number> = { environments: envCount, history: historyCount }

  return (
    <Tabs defaultValue="collections" className="flex h-full min-h-0 flex-col">
      <TabsList className="h-10 w-full shrink-0 justify-center gap-1.5 rounded-none bg-transparent p-0">
        {TABS.map(({ value, label, icon: Icon }) => (
          <TabsTrigger
            key={value}
            value={value}
            aria-label={label}
            title={counts[value] ? `${label} (${counts[value]})` : label}
            className="h-7 w-10 rounded-md p-0 text-muted-foreground data-[state=active]:bg-accent data-[state=active]:text-foreground data-[state=active]:shadow-none"
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="collections" className="mt-0 min-h-0 flex-1">
        <CollectionSidebar />
      </TabsContent>
      <TabsContent value="environments" className="mt-0 min-h-0 flex-1">
        <EnvironmentPanel />
      </TabsContent>
      <TabsContent value="history" className="mt-0 min-h-0 flex-1">
        <HistoryPanel embedded />
      </TabsContent>
    </Tabs>
  )
}
