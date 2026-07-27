import React from 'react'
import {
  Activity,
  ArrowLeft as ArrowLeftIcon,
  ArrowRight as ArrowRightIcon,
  Bell as BellIcon,
  Braces,
  Bug as BugIcon,
  Check as CheckIcon,
  CheckCircle as CheckCircleIcon,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock as ClockIcon,
  CloudUpload,
  Code as CodeIcon,
  Database as DatabaseIcon,
  DoorOpen,
  Droplet,
  Eye as EyeIcon,
  FileText as FileTextIcon,
  FlaskConical,
  GitBranch,
  HardDrive,
  Home,
  Info as InfoIcon,
  ListChecks as ListChecksIcon,
  MapPin as MapPinIcon,
  Maximize2,
  Minimize2,
  PencilLine,
  Play as PlayIcon,
  Pause as PauseIcon,
  Radio as RadioIcon,
  Scale,
  Settings,
  ShieldCheck as ShieldCheckIcon,
  SlidersHorizontal as SlidersHorizontalIcon,
  Thermometer as ThermometerIcon,
  Wifi,
  Workflow,
  Box,
  X as XIcon,
} from 'lucide-react'

const adapt = (Icon) => {
  const AdaptedIcon = ({ weight, mirrored, ...props }) => <Icon {...props} />
  return AdaptedIcon
}

export const ArrowLeft = adapt(ArrowLeftIcon)
export const ArrowRight = adapt(ArrowRightIcon)
export const Bell = adapt(BellIcon)
export const BracketsCurly = adapt(Braces)
export const Broadcast = adapt(RadioIcon)
export const Bug = adapt(BugIcon)
export const CaretDown = adapt(ChevronDown)
export const CaretRight = adapt(ChevronRight)
export const Check = adapt(CheckIcon)
export const CheckCircle = adapt(CheckCircleIcon)
export const Clock = adapt(ClockIcon)
export const CloudArrowUp = adapt(CloudUpload)
export const Code = adapt(CodeIcon)
export const Cube = adapt(Box)
export const Database = adapt(DatabaseIcon)
export const Door = adapt(DoorOpen)
export const Drop = adapt(Droplet)
export const Eye = adapt(EyeIcon)
export const FileText = adapt(FileTextIcon)
export const Flask = adapt(FlaskConical)
export const FlowArrow = adapt(Workflow)
export const Gear = adapt(Settings)
export const HardDrives = adapt(HardDrive)
export const House = adapt(Home)
export const Info = adapt(InfoIcon)
export const ListChecks = adapt(ListChecksIcon)
export const MapPin = adapt(MapPinIcon)
export const ArrowsOut = adapt(Maximize2)
export const ArrowsIn = adapt(Minimize2)
export const NotePencil = adapt(PencilLine)
export const Pause = adapt(PauseIcon)
export const Play = adapt(PlayIcon)
export const Pulse = adapt(Activity)
export const Radio = adapt(RadioIcon)
export const Scales = adapt(Scale)
export const ShieldCheck = adapt(ShieldCheckIcon)
export const SlidersHorizontal = adapt(SlidersHorizontalIcon)
export const Thermometer = adapt(ThermometerIcon)
export const TreeStructure = adapt(GitBranch)
export const Warning = adapt(CircleAlert)
export const WarningCircle = adapt(CircleAlert)
export const WifiHigh = adapt(Wifi)
export const X = adapt(XIcon)
