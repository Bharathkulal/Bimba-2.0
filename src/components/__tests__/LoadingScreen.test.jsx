import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LoadingScreen from '../LoadingScreen';

describe('LoadingScreen', () => {
  it('renders the existing college intro logo without error', () => {
    render(<LoadingScreen onAnimationComplete={vi.fn()} />);
    expect(screen.getByAltText(/dr\. b\.b\. hegde college/i)).toBeInTheDocument();
  });
});
