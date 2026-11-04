import { createContext, useContext } from 'react';

/** The name of the agent the person has chosen, for what the shell says. Claude, unless they chose another. */
export const AgentNameContext = createContext('Claude');

export const useAgentName = () => useContext(AgentNameContext);
