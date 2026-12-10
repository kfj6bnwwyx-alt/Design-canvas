import { useAgentName } from './agentName.ts';

/**
 * What to do first, in the panel while nothing is chosen: the three things the canvas is for, each with the key or the
 * place that starts it. It goes as soon as something is selected, so it needs no dismissing.
 */
export function FirstMoves() {
  const agent = useAgentName();
  return (
    <ul className="first-moves">
      <li>
        Click anything in a screen to change how it looks. Your changes collect under Edits, ready to send to {agent}.
      </li>
      <li>
        Press <kbd>C</kbd> then click to leave a comment.
      </li>
      <li>
        Choose something and ask {agent} to change it, from the {agent} tab.
      </li>
    </ul>
  );
}
