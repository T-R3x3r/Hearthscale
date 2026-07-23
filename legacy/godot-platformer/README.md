# 2D Platformer Game

A simple 2D platformer game built with Godot 4.2 and GDScript.

## Features

- **Smooth Player Movement**: Character with jumping, running, and idle animations
- **Advanced Jump Mechanics**: Coyote time and jump buffering for responsive controls
- **Camera System**: Smooth following camera with look-ahead and screen shake
- **Collectibles**: Coins and other items with particle effects
- **Moving Platforms**: Waypoint-based platform movement
- **Enemies**: Basic AI with patrol and chase behavior
- **Checkpoint System**: Save progress and respawn points
- **Level Management**: Level transitions and completion tracking
- **UI System**: Display coins, health, timer, and level information
- **Particle Effects**: Visual effects for various game events

## Controls

- **A/D or Arrow Keys**: Move left/right
- **W or Spacebar**: Jump
- **R**: Restart level (if configured)

## Project Structure

```
├── project.godot          # Main project configuration
├── scripts/              # All GDScript files
│   ├── Player.gd         # Main player character
│   ├── Camera2D.gd       # Camera controller
│   ├── Collectible.gd    # Collectible items
│   ├── MovingPlatform.gd # Moving platforms
│   ├── Enemy.gd          # Enemy AI
│   ├── LevelManager.gd   # Level management
│   ├── GameUI.gd         # User interface
│   ├── Checkpoint.gd     # Checkpoint system
│   ├── Door.gd           # Level transitions
│   └── ParticleEffect.gd # Visual effects
└── scenes/               # Scene files (to be created)
```

## Script Classes

All scripts include proper `class_name` declarations for easy importing:

- `Player` - Main character controller
- `GameCamera` - Camera controller with smooth following
- `Collectible` - Collectible items with animations
- `MovingPlatform` - Platform movement system
- `Enemy` - Enemy AI with patrol and chase
- `LevelManager` - Level progression and management
- `GameUI` - User interface controller
- `Checkpoint` - Checkpoint system with data persistence
- `Door` - Level transition system
- `ParticleEffect` - Visual effect system

## Setup Instructions

1. **Open in Godot**: Open the project in Godot 4.2 or later
2. **Create Scenes**: Create scene files for each script:
   - Player scene with CharacterBody2D, CollisionShape2D, AnimatedSprite2D
   - Camera scene with Camera2D
   - Collectible scene with Area2D, CollisionShape2D, Sprite2D
   - Moving platform scene with CharacterBody2D, CollisionShape2D, Sprite2D
   - Enemy scene with CharacterBody2D, CollisionShape2D, Sprite2D, Area2D
   - UI scene with Control and various Label nodes
   - Checkpoint scene with Area2D, CollisionShape2D, Sprite2D
   - Door scene with Area2D, CollisionShape2D, Sprite2D
   - Particle effect scene with GPUParticles2D

3. **Assign Scripts**: Each scene should have its corresponding script assigned
4. **Set Up Groups**: Add nodes to appropriate groups:
   - Player: "player"
   - LevelManager: "level_manager"
   - Collectibles: "collectibles"
   - Checkpoints: "checkpoints"
   - Doors: "doors"

## Key Features Explained

### Player Movement
- **Coyote Time**: Allows jumping for a short time after leaving a platform
- **Jump Buffering**: Queues jump input for more responsive controls
- **Variable Jump Height**: Release jump early for shorter jumps

### Camera System
- **Smooth Following**: Lerp-based camera movement
- **Look Ahead**: Camera anticipates player movement direction
- **Screen Shake**: Visual feedback for important events

### Collectible System
- **Automatic Collection**: Items are collected on contact
- **Particle Effects**: Visual feedback when collecting items
- **Bob Animation**: Items float up and down
- **Rotation**: Items rotate for visual appeal

### Enemy AI
- **Patrol Behavior**: Enemies move back and forth when not chasing
- **Player Detection**: Enemies chase the player when detected
- **Attack System**: Enemies can attack when close to player

### Checkpoint System
- **Data Persistence**: Saves checkpoint data for respawning
- **Visual Feedback**: Checkpoints change appearance when activated
- **Level Integration**: Works with level management system

## Customization

### Player Settings
- Adjust `speed` and `jump_velocity` in Player.gd
- Modify coyote time and jump buffer duration
- Change animation names to match your sprites

### Camera Settings
- Adjust `follow_speed` for camera responsiveness
- Modify `look_ahead_factor` for anticipation
- Change `shake_intensity` for screen shake strength

### Enemy Settings
- Set `patrol_distance` for patrol range
- Adjust `detection_range` for player detection
- Modify `attack_range` for attack distance

### Collectible Settings
- Change `rotation_speed` and `bob_speed` for animations
- Adjust `value` for different coin values
- Modify `collectible_type` for different item types

## Adding New Features

### New Enemy Types
1. Extend the `Enemy` class
2. Override movement or attack methods
3. Add new behavior patterns

### New Collectibles
1. Create new collectible types in `Collectible.gd`
2. Add corresponding particle effects
3. Update UI to display new items

### New Level Mechanics
1. Create new scripts extending appropriate base classes
2. Add to scene and assign scripts
3. Configure in the editor

## Troubleshooting

### Common Issues
- **Script not found**: Ensure scripts are properly assigned to nodes
- **Groups not working**: Check that nodes are added to correct groups
- **Physics issues**: Verify collision shapes are properly configured
- **Animation errors**: Make sure animation names match your sprite sheets

### Performance Tips
- Use object pooling for frequently created/destroyed objects
- Limit particle effect counts
- Optimize collision detection with proper layer masks

## License

This project is provided as-is for educational and development purposes. 