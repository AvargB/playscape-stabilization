import * as React from "react"
import { Icon } from "../Icon"
import {
    NavigationItem,
    type NavigationDestination,
} from "./NavigationItem"
import { socialPeople } from "../../socialData"
import { MAX_COMPARISON_GAMES } from "../../features/compare/types"

const currentProfile = socialPeople.find((person) => person.id === "you")

export const PRIMARY_NAVIGATION: NavigationDestination[] = [
    "Discover",
    "Browse",
    "Compare",
    "Wishlist",
    "Community",
    "Gaming Circles",
    "The Web",
]

export const MOBILE_NAVIGATION: NavigationDestination[] = [
    "Discover",
    "Browse",
    "Compare",
    "Wishlist",
    "Community",
    "Gaming Circles",
    "The Web",
]

export const COMMUNITY_NAVIGATION: NavigationDestination[] = [
    "Community",
    "The Web",
    "Gaming Circles",
]

export const STORE_NAVIGATION: NavigationDestination[] = [
    "Browse",
    "Compare",
]

interface MainNavigationProps {
    currentView: string
    atmosphere: string
    wishlistCount: number
    compareCount?: number
    cartCount?: number
    onOpenCart?: () => void
    menuOpen: boolean
    query: string
    onNavigate: (destination: NavigationDestination) => void
    onToggleMenu: () => void
    onQueryChange: (query: string) => void
    onSearchSubmit: () => void
}

export function MainNavigation({
    currentView,
    atmosphere,
    wishlistCount,
    compareCount = 0,
    cartCount = 0,
    onOpenCart,
    menuOpen,
    query,
    onNavigate,
    onToggleMenu,
    onQueryChange,
    onSearchSubmit,
}: MainNavigationProps) {
    const isPrimaryCurrent = (destination: NavigationDestination) =>
        destination === currentView ||
        (destination === "Community" &&
            ["Community", "Gaming Circles", "The Web"].includes(currentView)) ||
        (destination === "Gaming Circles" && currentView === "Gaming Circles") ||
        (destination === "The Web" && currentView === "The Web") ||
        (destination === "Browse" && ["Browse", "Compare"].includes(currentView))

    return (
        <>
            <header className="nav">
                <NavigationItem
                    destination="Discover"
                    label={
                        <>
                            <span className="brand-mark" />
                            playscape
                        </>
                    }
                    onNavigate={onNavigate}
                    className="brand"
                    ariaLabel="Playscape home"
                />
                <nav className="navlinks" aria-label="Main navigation">
                    {PRIMARY_NAVIGATION.map((destination) => (
                        <NavigationItem
                            key={destination}
                            destination={destination}
                            active={isPrimaryCurrent(destination)}
                            badgeCount={
                                destination === "Wishlist"
                                    ? wishlistCount
                                    : destination === "Compare"
                                        ? compareCount
                                        : undefined
                            }
                            onNavigate={onNavigate}
                        />
                    ))}
                </nav>
                <div className="navtools">
                    <button
                        type="button"
                        className="nav-theme"
                        aria-label={`Atmosphere: ${atmosphere}. Change`}
                        onClick={() => onNavigate("Personalization")}
                    >
                        <Icon
                            name={
                                atmosphere === "Winter"
                                    ? "snow"
                                    : atmosphere === "Summer"
                                        ? "sun"
                                        : atmosphere === "Spring"
                                            ? "flower"
                                            : "leaf"
                            }
                            size={16}
                        />
                    </button>
                    <label className="search" style={{ flexDirection: "row" }}>
                        <Icon name="search" size={15} />
                        <input
                            aria-label="Search games"
                            placeholder="Search games"
                            value={query}
                            onChange={(event) => onQueryChange(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") onSearchSubmit()
                            }}
                        />
                    </label>
                    <button
                        type="button"
                        className="compare-shortcut"
                        aria-label={`Open compare studio, ${compareCount} of ${MAX_COMPARISON_GAMES} games selected`}
                        aria-current={currentView === "Compare" ? "page" : undefined}
                        onClick={() => onNavigate("Compare")}
                    >
                        <Icon name="sliders" size={16} />
                        <span className="compare-shortcut-label">Compare</span>
                        <span className="compare-shortcut-count" aria-hidden="true">
                            {compareCount}/{MAX_COMPARISON_GAMES}
                        </span>
                    </button>
                    {onOpenCart && (
                        <button
                            type="button"
                            className="cart-button"
                            aria-label={`Open prototype cart, ${cartCount} ${
                                cartCount === 1 ? "game" : "games"
                            }`}
                            onClick={onOpenCart}
                        >
                            <Icon name="cart" size={17} />
                            {cartCount > 0 && (
                                <span className="cart-count" aria-hidden="true">
                                    {cartCount}
                                </span>
                            )}
                        </button>
                    )}
                    <button
                        type="button"
                        className="avatar"
                        aria-label="Open your player profile"
                        onClick={() => onNavigate("Profile")}
                    >
                        {currentProfile?.initials}
                    </button>
                    <button
                        type="button"
                        className="mobile-menu"
                        aria-label="Toggle navigation"
                        aria-expanded={menuOpen}
                        onClick={onToggleMenu}
                    >
                        <Icon name="menu" />
                    </button>
                </div>
            </header>
            {menuOpen && (
                <nav className="mobile-links" aria-label="Mobile navigation">
                    {MOBILE_NAVIGATION.map((destination) => (
                        <NavigationItem
                            key={destination}
                            destination={destination}
                            active={isPrimaryCurrent(destination)}
                            badgeCount={
                                destination === "Wishlist"
                                    ? wishlistCount
                                    : destination === "Compare"
                                        ? compareCount
                                        : undefined
                            }
                            onNavigate={onNavigate}
                        />
                    ))}
                </nav>
            )}
        </>
    )
}
