import { Minus, Monitor, Moon, Plus, Settings, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { type ThemeChoice, useTheme } from '@/hooks/useTheme'
import { resetZoom, useZoom, zoomIn, zoomOut } from '@/hooks/useZoom'

const choices: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export function SettingsMenu() {
  const { choice, setChoice } = useTheme()
  const { zoom, canZoomIn, canZoomOut, canReset } = useZoom()

  return (
    // modal, so that a click outside only closes it and never also reaches what is under it
    <Popover modal>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label="Settings"
        >
          <Settings className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Settings">
        <p className="text-xs font-medium text-muted-foreground">Theme</p>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          className="w-full"
          aria-label="Theme"
          value={choice}
          // Clicking the current choice again deselects it, which is not a theme.
          onValueChange={(next) => next && setChoice(next as ThemeChoice)}
        >
          {choices.map(({ value, label, icon: Icon }) => (
            <ToggleGroupItem key={value} value={value} className="flex-1">
              <Icon />
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-xs font-medium text-muted-foreground">Zoom</p>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Zoom out"
            disabled={!canZoomOut}
            onClick={zoomOut}
          >
            <Minus />
          </Button>
          <output className="w-12 text-center tabular-nums">{zoom}%</output>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Zoom in"
            disabled={!canZoomIn}
            onClick={zoomIn}
          >
            <Plus />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            disabled={!canReset}
            onClick={resetZoom}
          >
            Reset
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
