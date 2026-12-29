import { createContext } from "react";
import type { ProtocolClock } from "../format/time.ts";

export const ProtocolClockContext = createContext<ProtocolClock | null>(null);
