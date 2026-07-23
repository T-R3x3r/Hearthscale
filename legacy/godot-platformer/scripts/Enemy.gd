extends CharacterBody2D
class_name Enemy

@export var speed = 100.0
@export var patrol_distance = 200.0
@export var detection_range = 150.0
@export var attack_range = 50.0

@onready var sprite = $Sprite2D
@onready var collision_shape = $CollisionShape2D
@onready var detection_area = $DetectionArea

var start_position: Vector2
var patrol_direction = 1
var player = null
var is_chasing = false
var is_attacking = false

func _ready():
	start_position = global_position
	
	# Set up detection area
	if detection_area:
		detection_area.body_entered.connect(_on_detection_area_body_entered)
		detection_area.body_exited.connect(_on_detection_area_body_exited)

func _physics_process(delta):
	if is_attacking:
		return
	
	if player and is_chasing:
		# Chase player
		var direction = (player.global_position - global_position).normalized()
		velocity.x = direction.x * speed
		
		# Check if player is in attack range
		if global_position.distance_to(player.global_position) < attack_range:
			attack()
	else:
		# Patrol behavior
		patrol(delta)
	
	# Apply gravity
	if not is_on_floor():
		velocity.y += 980 * delta
	
	# Update sprite direction
	if sprite:
		sprite.flip_h = velocity.x < 0
	
	move_and_slide()

func patrol(_delta):
	velocity.x = patrol_direction * speed
	
	# Check if we've reached patrol limits
	if global_position.x > start_position.x + patrol_distance:
		patrol_direction = -1
	elif global_position.x < start_position.x - patrol_distance:
		patrol_direction = 1

func _on_detection_area_body_entered(body):
	if body is Player:
		player = body
		is_chasing = true

func _on_detection_area_body_exited(body):
	if body == player:
		player = null
		is_chasing = false

func attack():
	if is_attacking:
		return
	
	is_attacking = true
	print("Enemy attacks!")
	
	# Attack animation or effect could go here
	
	# Reset attack after delay
	await get_tree().create_timer(1.0).timeout
	is_attacking = false

func take_damage():
	print("Enemy takes damage!")
	# Death animation or effect could go here
	queue_free() 