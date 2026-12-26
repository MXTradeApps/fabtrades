import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CardPanel from '../../src/components/ui/CardPanel.jsx';
import { ThemeModeProvider } from '../../src/contexts/ThemeContext.jsx';

let receivedProps = null;
jest.mock('../../src/components/ui/CardList.jsx', () => (props) => {
  receivedProps = props;
  return <div data-testid="card-list">{props.cards.length} cards</div>;
});
jest.mock('../../src/components/search', () => ({
  SearchInput: () => <div data-testid="search-input" />,
  SearchDialog: () => null,
}));

const renderPanel = (props = {}) => {
  const merged = {
    cards: [{ name: 'Card A', price: 10, quantity: 1 }],
    cardOptions: [],
    inputValue: '',
    onInputChange: jest.fn(),
    onAddCard: jest.fn(),
    onRemoveCard: jest.fn(),
    onUpdateQuantity: jest.fn(),
    title: 'Their cards',
    ...props,
  };
  render(
    <ThemeProvider theme={createTheme()}>
      <ThemeModeProvider>
        <CardPanel {...merged} />
      </ThemeModeProvider>
    </ThemeProvider>
  );
  return merged;
};

describe('CardPanel', () => {
  beforeEach(() => {
    receivedProps = null;
  });

  test('renders the panel title', () => {
    renderPanel({ title: 'Their cards' });
    expect(screen.getByText('Their cards')).toBeInTheDocument();
  });

  test('renders the search input inline with the title', () => {
    renderPanel();
    expect(screen.getByTestId('search-input')).toBeInTheDocument();
  });

  test('renders the CardList child', () => {
    renderPanel();
    expect(screen.getByTestId('card-list')).toBeInTheDocument();
  });

  test('forwards the relevant props to CardList', () => {
    const merged = renderPanel();
    expect(receivedProps.cards).toBe(merged.cards);
    expect(receivedProps.onRemoveCard).toBe(merged.onRemoveCard);
    expect(receivedProps.onUpdateQuantity).toBe(merged.onUpdateQuantity);
  });
});
