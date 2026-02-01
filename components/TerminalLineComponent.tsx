
import React from 'react';
import { TerminalLine } from '../types';

interface Props {
  line: TerminalLine;
}

const TerminalLineComponent: React.FC<Props> = ({ line }) => {
  const isInput = line.type === 'input';
  const isOutput = line.type === 'output';

  const getPrefix = () => {
    if (isInput) {
      return (
        <span className="text-green-500 font-bold mr-2 shrink-0 select-none">
          {line.prefix}:~$
        </span>
      );
    }
    if (isOutput) {
       return (
        <span className="text-gray-500 font-bold mr-2 shrink-0 select-none">
          {line.prefix}:~$
        </span>
      );
    }
    
    switch (line.type) {
      case 'error':
        return <span className="text-red-600 font-bold mr-2 shrink-0 select-none">!</span>;
      case 'system':
        // For the initial line, we show a live indicator
        if (line.id === 'initial') {
          return (
            <span className="inline-flex items-center mt-1 mr-3 shrink-0 select-none">
              <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.8)]" />
            </span>
          );
        }
        return null;
      default:
        return null;
    }
  };

  const getContentStyle = () => {
    switch (line.type) {
      case 'input':
        // Bright white query for better contrast and visibility
        return 'text-[#ffffff] font-medium text-sm md:text-base brightness-125';
      case 'error':
        return 'text-red-500 text-sm md:text-base';
      case 'system':
        return 'text-gray-400 text-sm md:text-base';
      case 'output':
        // Light gray, slightly smaller font size, neat terminal layout
        return 'text-gray-300 text-[13px] md:text-[15px] leading-relaxed opacity-90 tracking-tight';
      default:
        return 'text-gray-300 text-sm md:text-base';
    }
  };

  return (
    <div className={`flex flex-row items-start font-mono ${line.type === 'system' && line.id === 'initial' ? 'mb-4' : 'mb-2'} w-full whitespace-pre-wrap break-words`}>
      {getPrefix()}
      <div className={`${getContentStyle()}`}>
        {line.content}
      </div>
    </div>
  );
};

export default TerminalLineComponent;
