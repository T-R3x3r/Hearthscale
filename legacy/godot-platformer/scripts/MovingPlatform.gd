extends CharacterBody2D
class_name MovingPlatform

@export var speed = 100.0
@export var wait_time = 1.0
@export var waypoints: Array[Vector2] = []

@onready var collision_shape = $CollisionShape2D

var current_waypoint_index = 0
var wait_timer = 0.0
var is_waiting = false

func _ready():
	if waypoints.size() < 2:
		# Create default waypoints if none provided
		waypoints = [
			global_position,
			global_position + Vector2(200, 0)
		]
	
	# Set initial position
	global_position = waypoints[0]

func _physics_process(delta):
	if waypoints.size() < 2:
		return
	
	if is_waiting:
		wait_timer -= delta
		if wait_timer <= 0:
			is_waiting = false
		return
	
	var target_waypoint = waypoints[current_waypoint_index]
	var direction = (target_waypoint - global_position).normalized()
	
	velocity = direction * speed
	
	# Move the platform
	move_and_slide()
	
	# Check if we've reached the waypoint
	if global_position.distance_to(target_waypoint) < 10:
		# Move to next waypoint
		current_waypoint_index = (current_waypoint_index + 1) % waypoints.size()
		
		# Start waiting
		is_waiting = true
		wait_timer = wait_time

func _on_body_entered(body):
	if body is CharacterBody2D:
		# Make the body a child of the platform
		body.get_parent().remove_child(body)
		add_child(body)
		body.global_position = global_position + (body.global_position - global_position)

func _on_body_exited(body):
	if body.get_parent() == self:
		# Remove the body from the platform
		remove_child(body)
		get_tree().current_scene.add_child(body)
		body.global_position = global_position + (body.global_position - global_position) 